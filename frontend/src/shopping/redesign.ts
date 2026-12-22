/**
 * Shopping List redesign (references `docs/screens/redesign/shopping/01, 02, 07, 08`).
 * Pure display rules only: which reason line a row shows, who in the family
 * added what, how the list splits by recipe, and which Holo bubbles show when.
 * Nothing here reads or writes the list; the screen keeps every action.
 */

import { nameKey } from './essentials';

// ── Row reason line ────────────────────────────────────────────────────────

export type ReasonKind = 'family' | 'recipe' | 'runningLow' | 'often' | 'holo' | 'source';

export interface ReasonLine {
  name: string;
  source?: string | null;
  recipe_id?: string | null;
  recipe_name?: string | null;
}

export interface ReasonContext {
  isFamily: boolean;
  isRunningLow: (name: string) => boolean;
  isBoughtOften: (name: string) => boolean;
  holoKeys: readonly string[];
}

/** One line under the product name, most specific first. */
export function reasonKind(line: ReasonLine, ctx: ReasonContext): ReasonKind {
  if (ctx.isFamily) return 'family';
  if (line.source === 'recipe' && line.recipe_id && line.recipe_name) return 'recipe';
  if (ctx.isRunningLow(line.name)) return 'runningLow';
  if (ctx.isBoughtOften(line.name)) return 'often';
  if (ctx.holoKeys.includes(nameKey(line.name))) return 'holo';
  return 'source';
}

/**
 * The +/− buttons only make sense where the shown number follows the stored
 * one. Weight and volume lines always show 1 piece, so for them the number is
 * only typed in, as before.
 */
export function canStepQuantity(unit: string | null | undefined, normalize: (q: number, u: string | null | undefined) => number): boolean {
  return normalize(2, unit) === 2 && normalize(3, unit) === 3;
}

// ── Family line ────────────────────────────────────────────────────────────

export interface FamilyAdders {
  /** The one member who added items, or null when several did. */
  name: string | null;
  total: number;
}

export function familyAdders(items: readonly { member_name?: string | null }[]): FamilyAdders {
  const names = new Set(items.map((i) => (i.member_name || '').trim()).filter(Boolean));
  return { name: names.size === 1 ? [...names][0] : null, total: items.length };
}

// ── By recipe ──────────────────────────────────────────────────────────────

export interface RecipeGroup<T> {
  /** null for the lines that do not belong to a recipe. */
  key: string | null;
  /** null for the lines without a recipe, and for a recipe known only by name. */
  recipeId: string | null;
  recipeName: string | null;
  items: T[];
}

function recipeOf(line: ReasonLine): string | null {
  return line.source === 'recipe' && line.recipe_id ? line.recipe_id : null;
}

/** The recipe a line was added for: its id, else its name (meal plan and Holo chat lines may carry only the name). */
function recipeKeyOf(line: ReasonLine): string | null {
  if (line.source !== 'recipe') return null;
  if (line.recipe_id) return line.recipe_id;
  const name = line.recipe_name?.trim();
  return name ? `name:${name.toLowerCase()}` : null;
}

/** Recipe groups in list order, then the lines without a recipe; every line is in exactly one group. */
export function groupByRecipe<T extends ReasonLine>(items: readonly T[]): RecipeGroup<T>[] {
  const groups = new Map<string, RecipeGroup<T>>();
  const other: T[] = [];
  for (const item of items) {
    const key = recipeKeyOf(item);
    if (!key) {
      other.push(item);
      continue;
    }
    const group = groups.get(key);
    if (group) group.items.push(item);
    else groups.set(key, { key, recipeId: item.recipe_id || null, recipeName: item.recipe_name ?? null, items: [item] });
  }
  const out = [...groups.values()];
  if (other.length > 0) out.push({ key: null, recipeId: null, recipeName: null, items: other });
  return out;
}

/**
 * The dish emoji for a recipe card without a photo (02). Chosen from the kind
 * of dish in the title, never from an ingredient; a pot of food otherwise.
 * Every glyph here exists in the Holo emoji set.
 */
const DISH_EMOJI: [RegExp, string][] = [
  [/\b(pizza)\b/i, '🍕'],
  [/\b(burger|cheeseburger)\b/i, '🍔'],
  [/\b(taco|tacos)\b/i, '🌮'],
  [/\b(burrito|wrap|wraps|shawarma)\b/i, '🌯'],
  [/\b(sushi|maki|nigiri|poke)\b/i, '🍣'],
  [/\b(ramen|noodle|noodles|pho|udon|soba|lo mein|pad thai)\b/i, '🍜'],
  [/\b(pasta|spaghetti|linguine|penne|tagliatelle|fettuccine|lasagn\w*|carbonara|bolognese|mac and cheese|gnocchi)\b/i, '🍝'],
  [/\b(curry|biryani|masala|dal|dahl)\b/i, '🍛'],
  [/\b(risotto|fried rice|pilaf|paella|rice bowl|rice)\b/i, '🍚'],
  [/\b(salad|slaw|tabbouleh)\b/i, '🥗'],
  [/\b(sandwich|toastie|panini)\b/i, '🥪'],
  [/\b(pancake|pancakes|crepe|crepes)\b/i, '🥞'],
  [/\b(waffle|waffles)\b/i, '🧇'],
  [/\b(omelette|omelet|scrambled|frittata|shakshuka|eggs?)\b/i, '🍳'],
  [/\b(pie|quiche|tart|galette)\b/i, '🥧'],
  [/\b(cake|cheesecake|brownie|brownies)\b/i, '🍰'],
  [/\b(cupcake|muffin|muffins)\b/i, '🧁'],
  [/\b(cookie|cookies|biscuit|biscuits)\b/i, '🍪'],
  [/\b(donut|doughnut|donuts)\b/i, '🍩'],
  [/\b(ice cream|gelato|sorbet)\b/i, '🍨'],
  [/\b(pudding|custard|panna cotta|flan)\b/i, '🍮'],
  [/\b(dumpling|dumplings|gyoza|pierogi|varenyky|ravioli)\b/i, '🥟'],
  [/\b(falafel|meatball|meatballs)\b/i, '🧆'],
  [/\b(kebab|gyros|pita|souvlaki)\b/i, '🥙'],
  [/\b(bento|lunch box)\b/i, '🍱'],
  [/\b(soup|stew|chili|chowder|broth|goulash|borscht|ragout|ragu|casserole|bake|hotpot)\b/i, '🍲'],
  [/\b(bread|loaf|focaccia|toast|baguette|buns?)\b/i, '🍞'],
  [/\b(smoothie|shake|milkshake|juice|lemonade)\b/i, '🥤'],
  [/\b(porridge|oatmeal|oats|granola|cereal|bowl)\b/i, '🥣'],
  [/\b(wings?|drumsticks?|roast chicken|fried chicken)\b/i, '🍗'],
  [/\b(steak|roast|brisket|ribs)\b/i, '🥩'],
  [/\b(stir[- ]fry|skillet|sauté|saute|hash|paella)\b/i, '🥘'],
];

export function dishEmoji(title: string | null | undefined): string {
  const text = (title || '').normalize('NFKC');
  for (const [pattern, emoji] of DISH_EMOJI) {
    if (pattern.test(text)) return emoji;
  }
  return '🍲';
}

/** Distinct recipes the list is shopping for ("Covers N meals"). */
export function recipesCovered(items: readonly ReasonLine[]): number {
  return new Set(items.map(recipeOf).filter(Boolean)).size;
}

// ── Holo suggestion bubbles ────────────────────────────────────────────────

export type BubbleKind = 'essentials' | 'recipe' | 'favourites' | 'budget';

export interface HoloBubble {
  id: string;
  kind: BubbleKind;
  text: string;
  /** Product emoji; null for the budget bubble, which shows a glyph. */
  emoji: string | null;
  action: 'add' | 'review';
}

/** Order on screen when Holo is tapped (reference 08). */
const TAPPED_ORDER: BubbleKind[] = ['essentials', 'recipe', 'favourites', 'budget'];
/** Which one flies out by itself once a day (reference 07). */
const DAILY_PRIORITY: BubbleKind[] = ['essentials', 'budget', 'favourites', 'recipe'];

export const MAX_BUBBLES = 3;
export const DISMISS_COOLDOWN_MS = 3 * 24 * 60 * 60 * 1000;
/** Seen / dismissed marks older than this are dropped so storage stays small. */
const KEEP_MS = 14 * 24 * 60 * 60 * 1000;

const byOrder = (order: BubbleKind[]) => (a: HoloBubble, b: HoloBubble) => order.indexOf(a.kind) - order.indexOf(b.kind);

/**
 * Up to three bubbles for the tapped state. The rows of the old "Ready for
 * your week" card always keep their place; Essentials fills a free slot.
 */
export function tappedBubbles(all: readonly HoloBubble[]): HoloBubble[] {
  const week = all.filter((b) => b.kind !== 'essentials').slice(0, MAX_BUBBLES);
  const essentials = all.filter((b) => b.kind === 'essentials').slice(0, MAX_BUBBLES - week.length);
  return [...essentials, ...week].sort(byOrder(TAPPED_ORDER));
}

export interface BubbleState {
  seen: Record<string, number>;
  dismissed: Record<string, number>;
  /** Local day (YYYY-MM-DD) the daily bubble last flew out. */
  lastAutoDay: string | null;
}

export const EMPTY_BUBBLE_STATE: BubbleState = { seen: {}, dismissed: {}, lastAutoDay: null };

export function localDay(d: Date): string {
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

export function isDismissed(state: BubbleState, id: string, now: number): boolean {
  const at = state.dismissed[id];
  return at != null && now - at < DISMISS_COOLDOWN_MS;
}

/** Red dot: a current suggestion the user has not opened and not dismissed. */
export function hasUnseen(bubbles: readonly HoloBubble[], state: BubbleState, now: number): boolean {
  return bubbles.some((b) => state.seen[b.id] == null && !isDismissed(state, b.id, now));
}

/** The one bubble that may fly out today, or null (already shown today, or nothing eligible). */
export function pickDailyBubble(bubbles: readonly HoloBubble[], state: BubbleState, now: Date): HoloBubble | null {
  if (state.lastAutoDay === localDay(now)) return null;
  const t = now.getTime();
  return [...bubbles].filter((b) => !isDismissed(state, b.id, t)).sort(byOrder(DAILY_PRIORITY))[0] ?? null;
}

function prune(map: Record<string, number>, now: number): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(map)) if (now - v < KEEP_MS) out[k] = v;
  return out;
}

export function markSeen(state: BubbleState, ids: readonly string[], now: number): BubbleState {
  const seen = prune(state.seen, now);
  for (const id of ids) seen[id] = now;
  return { ...state, seen };
}

export function markDismissed(state: BubbleState, id: string, now: number): BubbleState {
  const dismissed = prune(state.dismissed, now);
  dismissed[id] = now;
  return { ...state, dismissed, seen: { ...prune(state.seen, now), [id]: now } };
}

export function markAutoShown(state: BubbleState, now: Date): BubbleState {
  return { ...state, lastAutoDay: localDay(now) };
}

export function parseBubbleState(raw: string | null): BubbleState {
  if (!raw) return EMPTY_BUBBLE_STATE;
  try {
    const p = JSON.parse(raw);
    return {
      seen: p && typeof p.seen === 'object' && p.seen ? p.seen : {},
      dismissed: p && typeof p.dismissed === 'object' && p.dismissed ? p.dismissed : {},
      lastAutoDay: typeof p?.lastAutoDay === 'string' ? p.lastAutoDay : null,
    };
  } catch {
    return EMPTY_BUBBLE_STATE;
  }
}
