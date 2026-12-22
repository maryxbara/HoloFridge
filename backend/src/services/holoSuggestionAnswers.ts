/**
 * Answers to the topic chats' suggested questions.
 *
 * A suggested question is a button, so the app knows exactly what was asked:
 * the client sends its key (`shopping.sections`) next to the localized text.
 * The questions whose answer is the user's own data are answered here from
 * the database, on every plan, with no model call; a model never sees the
 * rows and so can never claim a list it was not shown is empty. The rest are
 * routed to the existing pipeline they belong to (the week planner, the
 * expiring list, the recipe base) or left to the model.
 *
 * The answer travels as language-neutral data (`holo_answer`): the app writes
 * the sentence in the user's language from its own locale files, so restored
 * history reads the same. `message_short` is the English fallback.
 *
 * Nothing here writes. A proposal ("add what's missing for tonight") is a
 * shopping card whose Add button the user taps; items already on the open list
 * are left out of it.
 */

import type { PlanId } from "../utils/userTier.js";
import {
  lowStock,
  missingForMeals,
  onList,
  remainingMeals,
  type AppContext,
  type AppListItem,
  type MissingItem,
} from "./holoAppContext.js";

/** Every suggested question the app can send, `${topic}.${key}`. */
export const SUGGESTION_KEYS: ReadonlySet<string> = new Set([
  "fridge.use_first", "fridge.cook_tonight", "fridge.storage", "fridge.low_on",
  "dieting.left", "dieting.fits", "dieting.lighter", "dieting.protein", "dieting.snack",
  "meal_plan.week", "meal_plan.swap", "meal_plan.shop", "meal_plan.prep",
  "activity.moved", "activity.eat_more", "activity.walk", "activity.rest_day",
  "shopping.missing", "shopping.usual", "shopping.tonight", "shopping.sections", "shopping.plan_week",
  "budget.cheapest", "budget.swaps", "budget.under", "budget.waste",
  "family.kids", "family.portions", "family.batch", "family.everyone",
]);

export function parseSuggestionKey(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const key = raw.trim();
  return SUGGESTION_KEYS.has(key) ? key : null;
}

export type AnswerKind = "list_sections" | "missing_week" | "missing_tonight" | "usuals" | "plan_week" | "kcal_left" | "low_stock";

export interface AnswerItem {
  name: string;
  quantity: number | null;
  unit: string | null;
  section?: string;
  on_list?: boolean;
}

export interface HoloAnswer {
  kind: AnswerKind;
  status: string;
  items?: AnswerItem[];
  total?: number;
  meals?: Array<{ date: string; slot: string; title: string }>;
  meal_count?: number;
  title?: string;
  on_list?: number;
  bought?: number;
  nutrition?: { target: number; eaten: number; remaining: number; over: number; protein_eaten: number; protein_target: number | null; meals: number };
}

export type SuggestionPlan =
  | { kind: "answer"; data: Record<string, unknown>; intent: string }
  | { kind: "week_plan" }
  | { kind: "intent"; intentKey: string }
  | null;

const LIST_LINES_MAX = 60;
const PROPOSAL_MAX = 40;
const USUALS_MAX = 8;
const LOW_MAX = 12;
const WEEK_MEALS_MAX = 21;

/** Store order and English names of the list's sections (frontend SHOPPING_LIST_CATEGORIES). */
export const SECTION_ORDER = [
  "vegetables_fruits", "dairy_eggs", "meat_fish_protein", "grains_bakery", "fats_oils",
  "ready_meals_leftovers", "sweets_snacks", "grains_pasta", "legumes_beans", "spices_seasonings",
  "baking", "canned_goods_jars", "drinks", "oils_vinegar_sauces", "essentials",
] as const;

const SECTION_NAMES_EN: Record<string, string> = {
  vegetables_fruits: "Vegetables & fruits",
  dairy_eggs: "Dairy & eggs",
  meat_fish_protein: "Meat, fish & protein",
  grains_bakery: "Grains & bakery",
  fats_oils: "Fats & oils",
  ready_meals_leftovers: "Ready meals",
  sweets_snacks: "Sweets & snacks",
  grains_pasta: "Grains & pasta",
  legumes_beans: "Legumes & beans",
  spices_seasonings: "Spices & seasonings",
  baking: "Baking",
  canned_goods_jars: "Canned goods & jars",
  drinks: "Drinks",
  oils_vinegar_sauces: "Oils, vinegar & sauces",
  essentials: "Household essentials",
};

const PIECE_UNITS = new Set(["", "pieces", "piece", "pcs", "pc"]);

/** "1 L", "400 g", "3" — the English fallback's amount. */
function amountText(quantity: number | null, unit: string | null, pieces = ""): string | null {
  if (quantity == null || !(quantity > 0)) return null;
  const n = Math.round(quantity * 100) / 100;
  const u = String(unit ?? "").trim();
  return PIECE_UNITS.has(u.toLowerCase()) ? `${n}${pieces}` : `${n} ${u}`;
}

function line(item: { name: string; quantity: number | null; unit: string | null }): string {
  const amount = amountText(item.quantity, item.unit);
  return amount ? `- ${item.name} · ${amount}` : `- ${item.name}`;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** The confirmable card for a proposal; the Add button is the user's tap. */
function proposalCard(items: MissingItem[]) {
  return {
    type: "shopping_list" as const,
    title: "",
    groups: [
      {
        group: "",
        items: items.slice(0, PROPOSAL_MAX).map((item) => {
          const qty = amountText(item.quantity, item.unit, " pcs");
          return qty ? { name: item.name, qty } : { name: item.name };
        }),
      },
    ],
  };
}

const OPEN_SHOPPING = { type: "open_screen" as const, label: "Shopping list", params: { screen: "shopping" } };
const OPEN_MEAL_PLAN = { type: "open_screen" as const, label: "Meal plan", params: { screen: "meal_plan" } };
const OPEN_KCAL = { type: "open_screen" as const, label: "Today's kcal", params: { screen: "kcal" } };
const ask = (suggestion: string, label: string) => ({ type: "ask" as const, label, params: { suggestion } });

function payload(answer: HoloAnswer, message: string, options: { card?: ReturnType<typeof proposalCard>; actions?: unknown[] } = {}) {
  return {
    mode: options.card ? ("shopping_list" as const) : ("inventory_help" as const),
    message_short: message,
    grounding: { used_from_inventory: [], expiring_soon_used: [], missing_items: [] },
    cards: options.card ? [options.card] : [],
    actions: options.actions ?? [],
    holo_answer: answer,
  };
}

function sectionRank(section: string): number {
  const i = (SECTION_ORDER as readonly string[]).indexOf(section);
  return i < 0 ? SECTION_ORDER.length : i;
}

async function listSections(ctx: AppContext) {
  const list = await ctx.shoppingList();
  if (list.status === "unavailable") {
    return payload({ kind: "list_sections", status: "unavailable" }, "I could not open your shopping list just now, so try again in a moment.", { actions: [OPEN_SHOPPING] });
  }
  if (list.status === "empty") {
    const bought = list.data.boughtCount;
    return payload(
      { kind: "list_sections", status: "empty", bought },
      bought > 0 ? "Everything on your shopping list is already ticked off." : "Your shopping list is empty, so there is nothing to group yet.",
      { actions: [OPEN_SHOPPING] }
    );
  }
  const open = list.data.open.slice(0, LIST_LINES_MAX);
  const items: AnswerItem[] = open.map((i) => ({ name: i.name, quantity: i.quantity, unit: i.unit, section: i.section }));
  const groups = new Map<string, AppListItem[]>();
  for (const item of [...open].sort((a, b) => sectionRank(a.section) - sectionRank(b.section))) {
    groups.set(item.section, [...(groups.get(item.section) ?? []), item]);
  }
  const body = [...groups.entries()]
    .map(([section, rows]) => [`**${SECTION_NAMES_EN[section] ?? "Other"}**`, ...rows.map(line)].join("\n"))
    .join("\n\n");
  return payload(
    { kind: "list_sections", status: "ok", items, total: list.data.open.length },
    `Here are your ${plural(list.data.open.length, "item", "items")} by store section.\n\n${body}`,
    { actions: [OPEN_SHOPPING] }
  );
}

async function missingWeek(ctx: AppContext) {
  const [plan, inventory, list] = await Promise.all([ctx.plan(), ctx.inventory(), ctx.shoppingList()]);
  if (plan.status === "unavailable" || inventory.status === "unavailable" || list.status === "unavailable") {
    return payload({ kind: "missing_week", status: "unavailable" }, "I could not read your meal plan, fridge and list just now, so try again in a moment.", { actions: [OPEN_MEAL_PLAN] });
  }
  const meals = plan.status === "ok" ? remainingMeals(plan.data, ctx.today) : [];
  if (meals.length === 0) {
    return payload(
      { kind: "missing_week", status: "no_plan" },
      "You have no meals planned for the rest of this week, so I can plan them first.",
      { actions: [ask("shopping.plan_week", "Plan my meals for this week."), OPEN_MEAL_PLAN] }
    );
  }
  const { missing, onListCount } = missingForMeals(meals, inventory.data, list.data.open);
  if (missing.length === 0) {
    return payload(
      { kind: "missing_week", status: "complete", meal_count: meals.length, on_list: onListCount },
      `Your fridge and list already cover the ${plural(meals.length, "planned meal", "planned meals")} left this week.`,
      { actions: [OPEN_SHOPPING] }
    );
  }
  const items = missing.slice(0, PROPOSAL_MAX).map((m) => ({ name: m.name, quantity: m.quantity, unit: m.unit }));
  return payload(
    { kind: "missing_week", status: "ok", items, total: missing.length, meal_count: meals.length, on_list: onListCount },
    `For the ${plural(meals.length, "meal", "meals")} left this week you still need ${plural(missing.length, "item", "items")}; tap Add to put them on your list.`,
    { card: proposalCard(missing) }
  );
}

async function missingTonight(ctx: AppContext) {
  const [plan, inventory, list] = await Promise.all([ctx.plan(), ctx.inventory(), ctx.shoppingList()]);
  if (plan.status === "unavailable" || inventory.status === "unavailable" || list.status === "unavailable") {
    return payload({ kind: "missing_tonight", status: "unavailable" }, "I could not read your meal plan, fridge and list just now, so try again in a moment.", { actions: [OPEN_MEAL_PLAN] });
  }
  const dinner = plan.data.meals.find((m) => m.date === ctx.today && m.slot === "dinner" && !m.logged);
  if (!dinner) {
    return payload(
      { kind: "missing_tonight", status: "no_dinner" },
      "There is no dinner on your plan for tonight, so I can suggest one from your fridge.",
      { actions: [ask("fridge.cook_tonight", "What can I cook tonight from what I have?"), OPEN_MEAL_PLAN] }
    );
  }
  const { missing, onListCount } = missingForMeals([dinner], inventory.data, list.data.open);
  if (missing.length === 0) {
    return payload(
      { kind: "missing_tonight", status: "complete", title: dinner.title, on_list: onListCount },
      onListCount > 0
        ? `Everything else for ${dinner.title} is already on your list or in your fridge.`
        : `You already have everything for ${dinner.title}.`,
      { actions: [OPEN_SHOPPING] }
    );
  }
  const items = missing.map((m) => ({ name: m.name, quantity: m.quantity, unit: m.unit }));
  return payload(
    { kind: "missing_tonight", status: "ok", title: dinner.title, items, total: missing.length, on_list: onListCount },
    `${dinner.title} still needs ${plural(missing.length, "item", "items")}; tap Add to put them on your list.`,
    { card: proposalCard(missing) }
  );
}

async function usualBuys(ctx: AppContext, userPlan: PlanId) {
  if (userPlan === "free") {
    return payload({ kind: "usuals", status: "locked" }, "Your usual buys are part of Standard and Premium.", { actions: [OPEN_SHOPPING] });
  }
  const [usuals, list] = await Promise.all([ctx.usuals(), ctx.shoppingList()]);
  if (usuals.status === "unavailable") {
    return payload({ kind: "usuals", status: "unavailable" }, "I could not read your past shopping lists just now, so try again in a moment.", { actions: [OPEN_SHOPPING] });
  }
  if (usuals.data.length === 0) {
    return payload(
      { kind: "usuals", status: "too_little" },
      "I need a couple more shops ticked off on your list before I can tell what you usually buy.",
      { actions: [OPEN_SHOPPING] }
    );
  }
  const open = list.status === "ok" ? list.data.open : [];
  const top = usuals.data.slice(0, USUALS_MAX).map((u) => ({ name: u.name, quantity: u.quantity, unit: u.unit, on_list: onList(u.name, open) }));
  const toAdd = top.filter((u) => !u.on_list);
  const body = top.map((u) => `${line(u)}${u.on_list ? " (on your list)" : ""}`).join("\n");
  return payload(
    { kind: "usuals", status: "ok", items: top, total: usuals.data.length, on_list: top.length - toAdd.length },
    `These are what you buy most often.\n\n${body}`,
    toAdd.length > 0 ? { card: proposalCard(toAdd) } : { actions: [OPEN_SHOPPING] }
  );
}

function weekdayEn(date: string): string {
  return new Date(`${date}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", timeZone: "UTC" });
}

async function planWeek(ctx: AppContext) {
  const plan = await ctx.plan();
  if (plan.status === "unavailable") {
    return payload({ kind: "plan_week", status: "unavailable" }, "I could not open your meal plan just now, so try again in a moment.", { actions: [OPEN_MEAL_PLAN] });
  }
  const meals = plan.data.meals.filter((m) => m.date >= ctx.today).slice(0, WEEK_MEALS_MAX);
  if (meals.length === 0) {
    return payload(
      { kind: "plan_week", status: "no_plan" },
      "You have no meal plan for this week yet, so I can make one.",
      { actions: [ask("shopping.plan_week", "Plan my meals for this week."), OPEN_MEAL_PLAN] }
    );
  }
  const days = new Map<string, string[]>();
  for (const meal of meals) days.set(meal.date, [...(days.get(meal.date) ?? []), `- ${meal.slot}: ${meal.title}`]);
  const body = [...days.entries()].map(([date, rows]) => [`**${weekdayEn(date)}**`, ...rows].join("\n")).join("\n\n");
  return payload(
    { kind: "plan_week", status: "ok", meals: meals.map((m) => ({ date: m.date, slot: m.slot, title: m.title })), meal_count: meals.length },
    `Here is what is planned from today.\n\n${body}`,
    { actions: [OPEN_MEAL_PLAN] }
  );
}

async function kcalLeft(ctx: AppContext) {
  const nutrition = await ctx.nutritionToday();
  if (nutrition.status === "unavailable") {
    return payload({ kind: "kcal_left", status: "unavailable" }, "I could not read today's meals just now, so try again in a moment.", { actions: [OPEN_KCAL] });
  }
  const n = nutrition.data;
  if (!n.kcalTarget) {
    return payload({ kind: "kcal_left", status: "no_goal" }, "You have no calorie goal yet, so set one and I will count down from it.", { actions: [OPEN_KCAL] });
  }
  const remaining = Math.max(0, n.kcalTarget - n.kcalEaten);
  const over = Math.max(0, n.kcalEaten - n.kcalTarget);
  const nutritionData = { target: n.kcalTarget, eaten: n.kcalEaten, remaining, over, protein_eaten: n.proteinEaten, protein_target: n.proteinTarget, meals: n.mealsLogged };
  const message = over > 0
    ? `You are ${over} kcal over your ${n.kcalTarget} kcal goal today.`
    : n.mealsLogged === 0
      ? `Nothing is logged yet today, so all ${n.kcalTarget} kcal of your goal are left.`
      : `You have ${remaining} kcal left of your ${n.kcalTarget} kcal goal today.`;
  return payload({ kind: "kcal_left", status: over > 0 ? "over" : n.mealsLogged === 0 ? "none_logged" : "ok", nutrition: nutritionData }, message, { actions: [OPEN_KCAL] });
}

async function lowOn(ctx: AppContext) {
  const [inventory, list] = await Promise.all([ctx.inventory(), ctx.shoppingList()]);
  if (inventory.status === "unavailable") {
    return payload({ kind: "low_stock", status: "unavailable" }, "I could not open your fridge just now, so try again in a moment.");
  }
  if (inventory.status === "empty") {
    return payload({ kind: "low_stock", status: "empty_fridge" }, "Your fridge has nothing in it yet, so add what you have first.", { actions: [{ type: "open_screen", label: "Add product", params: { screen: "add_item" } }] });
  }
  const low = lowStock(inventory.data);
  if (low.length === 0) {
    return payload({ kind: "low_stock", status: "none" }, "Nothing in your fridge is running low.");
  }
  const open = list.status === "ok" ? list.data.open : [];
  const items = low.slice(0, LOW_MAX).map((i) => ({ name: i.name, quantity: i.quantity, unit: i.unit, on_list: onList(i.name, open) }));
  const toAdd = items.filter((i) => !i.on_list).map((i) => ({ name: i.name, quantity: null, unit: null }));
  const body = items.map((i) => `${line(i)}${i.on_list ? " (on your list)" : ""}`).join("\n");
  return payload(
    { kind: "low_stock", status: "ok", items, total: low.length, on_list: items.length - toAdd.length },
    `You are running low on ${plural(low.length, "item", "items")}.\n\n${body}`,
    toAdd.length > 0 ? { card: proposalCard(toAdd) } : { actions: [OPEN_SHOPPING] }
  );
}

const DATA_HANDLERS: Record<string, (ctx: AppContext, userPlan: PlanId) => Promise<Record<string, unknown>>> = {
  "shopping.sections": (ctx) => listSections(ctx),
  "shopping.missing": (ctx) => missingWeek(ctx),
  "meal_plan.shop": (ctx) => missingWeek(ctx),
  "shopping.tonight": (ctx) => missingTonight(ctx),
  "shopping.usual": (ctx, plan) => usualBuys(ctx, plan),
  "meal_plan.week": (ctx) => planWeek(ctx),
  "dieting.left": (ctx) => kcalLeft(ctx),
  "fridge.low_on": (ctx) => lowOn(ctx),
};

/**
 * How a suggested question is answered. `null` leaves it to the ordinary
 * pipeline (the model on Premium) with the app data in its prompt.
 */
export async function planSuggestion(
  key: string | null | undefined,
  args: { ctx: AppContext; userPlan: PlanId; isPremium: boolean }
): Promise<SuggestionPlan> {
  if (!key || !SUGGESTION_KEYS.has(key)) return null;
  const handler = DATA_HANDLERS[key];
  if (handler) return { kind: "answer", data: await handler(args.ctx, args.userPlan), intent: `SUGGESTION:${key}` };
  if (key === "shopping.plan_week") return { kind: "week_plan" };
  if (key === "fridge.use_first" || key === "budget.waste") return { kind: "intent", intentKey: "show_expiring" };
  // Premium answers it from the recipe base or the model; the free pipeline
  // only reaches the base through the explicit intent.
  if (key === "fridge.cook_tonight" && !args.isPremium) return { kind: "intent", intentKey: "suggest_from_inventory" };
  return null;
}
