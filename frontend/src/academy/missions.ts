/**
 * Cook missions (spec 8, screen 12). One shape for every source:
 *   - handwritten: `content/missions.json` (days 7, 9, 12, 18, 20);
 *   - streak: the Day-3 / Day-14 recipe the streak keeps, or its diet-safe twin;
 *   - rank: the recipe kept for the user's rank, for day 21;
 *   - suggestions: library recipes for the user's pantry (day 5 rescue, day 16 pick).
 * "From your fridge" lists only what is really at home, matched by catalog key.
 */

import type { InventoryItem } from '@/store/useInventoryStore';
import { normalizeRecipe, type Recipe } from '@/store/useRecipeStore';
import { STREAK_REWARDS, rewardRecipeId } from '@/streak/rewards';
import { RANK_RECIPES } from '@/achievements/rankRecipes';
import { RANKS, rankForLevel } from '@/achievements/catalog';
import { daysLeft, rescueItems } from '@/rescue/mission';
import missionsJson from './content/missions.json';
import type { AcademyPathNode } from './content/schema';

/** Spec 8: an item "ends soon" within this many days. */
export const ENDS_SOON_DAYS = 3;
/** Spec 4.5: fewer products than this turns a fridge mission into a plan mission. */
export const MIN_FRIDGE = 2;

export interface MissionStep {
  /** i18n key (handwritten) or the recipe's own text (library). */
  key?: string;
  text?: string;
  timer_s?: number;
  source_ref?: string;
}

export interface MissionIngredient {
  key?: string;
  text?: string;
  product_key?: string;
}

export interface Mission {
  id: string;
  titleKey?: string;
  title?: string;
  minutes: number;
  holoKey?: string;
  ingredients: MissionIngredient[];
  steps: MissionStep[];
  /** Library recipe id, for the full recipe page. */
  recipeId?: string;
  /** The recipe's photo (25 Nov 2026: the cook day shows the dish). */
  imageUrl?: string | null;
}

interface MissionJson {
  id: string;
  titleKey: string;
  holoKey: string;
  minutes: number;
  ingredients: { product_key: string; key: string }[];
  steps: { key: string; timer_s?: number; source_ref?: string }[];
}

const MISSIONS = missionsJson as MissionJson[];

export function handwrittenMission(id: string): Mission | null {
  const m = MISSIONS.find((x) => x.id === id);
  if (!m) return null;
  return { id: m.id, titleKey: m.titleKey, holoKey: m.holoKey, minutes: m.minutes, ingredients: m.ingredients.map((i) => ({ key: i.key, product_key: i.product_key })), steps: m.steps.map((s) => ({ ...s })) };
}

/** A library recipe as a mission; null when it has no steps to walk through. */
export function recipeMission(raw: unknown): Mission | null {
  const r: Recipe = normalizeRecipe(raw);
  const steps = (r.instructions ?? r.steps?.map((s) => s.description) ?? []).map((s) => String(s ?? '').trim()).filter(Boolean);
  if (!r.id || !r.title || steps.length === 0) return null;
  const minutes = Number(r.cook_time ?? r.cookTime ?? 0) + Number(r.prep_time ?? r.prepTime ?? 0);
  return {
    id: `recipe:${r.id}`,
    title: r.title,
    recipeId: r.id,
    imageUrl: (r as { image_url?: string | null }).image_url ?? null,
    minutes: minutes > 0 ? Math.round(minutes) : 0,
    ingredients: (r.ingredients ?? []).filter((i) => i?.name).map((i) => ({ text: String(i.name) })),
    steps: steps.map((text) => ({ text, ...(timerFromText(text) ? { timer_s: timerFromText(text)! } : {}) })),
  };
}

/**
 * A timer read from the step's own words (25 Nov 2026: "bake 12–15 minutes" had
 * no timer). The longer end of a range, minutes or hours, in the app's languages.
 * Short waits under a minute and anything over three hours are left alone.
 */
export function timerFromText(text: string): number | null {
  const m = String(text).match(/(\d+(?:[.,]\d+)?)(?:\s*(?:[–—-]|to|до|bis|à|a|–)\s*(\d+(?:[.,]\d+)?))?\s*(хв|хвилин|мин|минут|min|minutes?|mins?|minuten|minutos|minuti|minut|minuč|minuter|minutter|minuuttia|minute|год|годин|час|hours?|hrs?|h\b|stunden?|heures?|horas?|ore|godzin|valand|timm|tim|tuntia|ore)/i);
  if (!m) return null;
  const n = Number((m[2] ?? m[1]).replace(',', '.'));
  const hours = /^(год|годин|час|hour|hr|h$|stund|heure|hora|ore|godzin|valand|timm|tim\b|tunt)/i.test(m[3]);
  const s = Math.round(n * (hours ? 3600 : 60));
  return s >= 60 && s <= 3 * 3600 ? s : null;
}

const STEP_LINES: [RegExp, string][] = [
  [/onion|цибул|лук|zwiebel|oignon|cebolla|cipoll|cebul|svogūn|ui\b|lök|løg|sipul|ceap/i, 'academy.holo.cook_onion'],
  [/\begg|яйц|яєч|eier?\b|œuf|huevo|uov|jaj|kiauš|ägg|æg|muna|ou[ăa]\b/i, 'academy.holo.cook_egg'],
  [/dough|knead|тіст|тест|міс[иі]|teig|pâte|masa|impast|ciast|tešl|deeg|deg\b|taikin|aluat/i, 'academy.holo.cook_dough'],
  [/sauce|deglaze|соус|soße|sauce|salsa|sos\b|padaž|saus|kastike/i, 'academy.holo.cook_sauce'],
  [/stir|поміш|помеш|перемішу|rühr|remu|remov|mescol|miesz|maiš|roer|rör|rør|sekoit|amestec/i, 'academy.holo.cook_stir'],
  [/\brest|відпоч|охолод|отдох|ruhen|repos|reposar|ripos|odpocz|pailsė|rusten|vila|hvile|lepää|odihn/i, 'academy.holo.cook_rest'],
  [/taste|скушт|попроб|abschmeck|goûte|prueba|assaggi|spróbuj|paragau|proef|smaka|smag|maista|gust/i, 'academy.holo.cook_taste'],
  [/salt|season|сол|сіль|приправ|salz|sel\b|sal\b|sale\b|sól|druskin|zout|salta|salte|suola|sare/i, 'academy.holo.cook_salt'],
  [/serve|plate|подав|тарілк|подай|servier|serv|sirv|podaj|patiek|opdienen|servera|server|tarjoa/i, 'academy.holo.cook_plate'],
  [/pan\b|fry|sear|сковор|пательн|смаж|обсмаж|pfanne|poêle|sartén|padell|patel|keptuv|koekenpan|stekpann|pande|pannu|tigai/i, 'academy.holo.cook_pan'],
];

/** Holo's line that fits this step's words; the timer line when the step has one; else a calm general line. */
export function holoLineForStep(mission: Mission, step: number, text: string, hasTimer: boolean, lines: readonly string[]): string {
  if (step === 0 && mission.holoKey) return mission.holoKey;
  const hit = STEP_LINES.find(([re]) => re.test(text));
  if (hit) return hit[1];
  if (hasTimer) return 'academy.holo.cook_timer';
  if (step === mission.steps.length - 1) return 'academy.holo.cook_done';
  const calm = ['academy.holo.cook_next', 'academy.holo.cook_quiet', 'academy.holo.cook_ready'].filter((k) => lines.includes(k));
  return calm.length ? calm[step % calm.length] : holoLineFor(mission, step, lines);
}

/** The kept recipe for a streak day: the main one, or the diet-safe one when the main one clashes. */
export function streakRecipeId(day: number, avoided: ReadonlySet<string>): string | null {
  const reward = STREAK_REWARDS.find((r) => r.day === day);
  return reward ? rewardRecipeId(reward, avoided) : null;
}

/** Day 21's signature dish: the recipe kept for the user's rank, or the nearest one below (the first before Commis). */
export function rankRecipeId(level: number, avoided: ReadonlySet<string>): string {
  const order = RANKS.map((r) => r.key);
  const at = order.indexOf(rankForLevel(level).key);
  const kept = [...RANK_RECIPES].reverse().find((r) => order.indexOf(r.rank) <= at) ?? RANK_RECIPES[0];
  return rewardRecipeId(kept, avoided);
}

export type MissionSource =
  | { kind: 'handwritten'; id: string }
  | { kind: 'recipe'; recipeId: string }
  | { kind: 'suggestions'; pick: 'rescue' | 'choose' }
  | { kind: 'none' };

export function missionSource(node: AcademyPathNode, avoided: ReadonlySet<string>, level: number): MissionSource {
  const recipe = node.recipe;
  if (node.task === 'rescue') return { kind: 'suggestions', pick: 'rescue' };
  if (!recipe) return { kind: 'none' };
  if (recipe.kind === 'handwritten' && recipe.id) return { kind: 'handwritten', id: recipe.id };
  if (recipe.kind === 'streak' && recipe.day) {
    const id = streakRecipeId(recipe.day, avoided);
    return id ? { kind: 'recipe', recipeId: id } : { kind: 'none' };
  }
  if (recipe.kind === 'rank') return { kind: 'recipe', recipeId: rankRecipeId(level, avoided) };
  if (recipe.kind === 'tag') return { kind: 'suggestions', pick: 'choose' };
  return { kind: 'none' };
}

export interface FridgeRow {
  /** Index in `mission.ingredients`. */
  ingredient: number;
  item: InventoryItem;
  days: number | null;
  endsSoon: boolean;
  /** The Rescue mission's own rule (`rescueItems`): only this is recorded as rescued_cooked and pays rescue XP. */
  rescue: boolean;
}

/** Real stock only: no items already used up or in the bin. */
export function inStock(items: readonly InventoryItem[]): InventoryItem[] {
  return items.filter((i) => Number(i.quantity) > 0);
}

/**
 * One fridge item per ingredient (the one that ends soonest), matched by
 * catalog key: for a handwritten mission its own key, for a recipe the key of
 * the ingredient's name. `keyOf` maps names to keys (from /api/academy/match).
 */
export function fridgeRows(mission: Mission, items: readonly InventoryItem[], keyOf: ReadonlyMap<string, string | null>, now: Date = new Date()): FridgeRow[] {
  const rows: FridgeRow[] = [];
  const used = new Set<string>();
  const byEnd = [...inStock(items)].sort((a, b) => String(a.expiration_date ?? '9999').localeCompare(String(b.expiration_date ?? '9999')));
  for (const [index, ing] of mission.ingredients.entries()) {
    const key = ing.product_key ?? (ing.text ? keyOf.get(ing.text) : null);
    if (!key) continue;
    const item = byEnd.find((i) => !used.has(i.id) && keyOf.get(i.name) === key);
    if (!item) continue;
    used.add(item.id);
    const days = daysLeft(item.expiration_date, now);
    rows.push({ ingredient: index, item, days, endsSoon: days !== null && days <= ENDS_SOON_DAYS, rescue: rescueItems([item], now).length === 1 });
  }
  return rows;
}

/**
 * Spec 8 selection for a library pick: recipes that use a product ending
 * within 3 days come first, the one using the soonest such product first.
 * Day 5 takes the first; day 16 offers the first three.
 */
export function rankSuggestions(missions: readonly Mission[], items: readonly InventoryItem[], keyOf: ReadonlyMap<string, string | null>, now: Date = new Date()): Mission[] {
  const score = (m: Mission) => {
    const rows = fridgeRows(m, items, keyOf, now);
    const soon = rows.filter((r) => r.endsSoon).map((r) => r.days ?? 0);
    return { soonest: soon.length ? Math.min(...soon) : Infinity, soon: soon.length, home: rows.length };
  };
  return [...missions]
    .map((m, i) => ({ m, i, s: score(m) }))
    .sort((a, b) => a.s.soonest - b.s.soonest || b.s.soon - a.s.soon || b.s.home - a.s.home || a.i - b.i)
    .map((x) => x.m);
}

/** The cook Photo is hidden in 1.3, so its Holo line is too. */
const HIDDEN_COOK_LINES = new Set(['academy.holo.cook_photo']);
export const cookLines = (all: readonly string[]): string[] => all.filter((k) => !HIDDEN_COOK_LINES.has(k));

/** A stable Holo line per step, from the calm cook list; a mission's own line leads. */
export function holoLineFor(mission: Mission, step: number, lines: readonly string[]): string {
  if (step === 0 && mission.holoKey) return mission.holoKey;
  let h = 0;
  for (const c of `${mission.id}:${step}`) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return lines[h % lines.length];
}

/** Spec 9.1: +25, +5 a rescued product, at most +15. Shown offline; the server's number wins. */
export function cookXp(rescued: number): number {
  return 25 + Math.min(15, 5 * Math.max(0, rescued));
}
