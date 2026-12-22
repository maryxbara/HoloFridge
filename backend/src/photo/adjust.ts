/**
 * Changes to a meal Holo already showed — "half of each dish", "without
 * avocado", "70 % of the salad", "no yolks", "my portion was 63 g" — applied
 * to the card's own rows, with no model and no database call.
 *
 * What changed is read elsewhere: by the router on a follow-up message
 * (`meal_adjust`), or by `wholeMealShare` on the message sent with a photo.
 * Here the change becomes grams, and grams become numbers through the same
 * per-100 g values the card was built from: a row with its own `per_100g` is
 * recomputed from it, a database row is its stored figures scaled to the new
 * grams (`scaleMacros`, as a logged item's gram correction is). The numbers
 * therefore stay those of the original lookup; a follow-up cannot drift to
 * another database hit by looking the food up again.
 *
 * A share is always of the whole dish (`grams_full`, kept on the first change),
 * never of what an earlier change left: "70 % of the salad" after "half of
 * each" means 70 % of the salad, not 35 %.
 *
 * Only a removed part ("no yolks") needs a new lookup — what is left, in
 * English (`replace_en`) — and the caller does it; until then the row stays as
 * it was, so an unmatched part never silently drops the food.
 */

import { itemMacros, mealEstimate, portionRange, scaleMacros, type EstimatedItem, type MealEstimate, type Per100 } from '../nutrition/math.js';
import { normalizeName } from '../nutrition/ground.js';
import { presetsFor } from './analyze.js';
import type { PreviewItem } from './previewStore.js';

export interface MealAdjustOp {
  /** A row's name as the card shows it, or "*" for every row. */
  name: string;
  /** Eaten share of the whole dish: 0 left out, 1 unchanged. */
  share?: number | null;
  /** The eaten grams, when the user said them. */
  grams?: number | null;
  /** What is left when a part was removed, in English ("egg white"). */
  replace_en?: string | null;
  /** The same in the user's words, for the card. */
  replace_name?: string | null;
}

/** A share above this reads as a mistake, not a second helping. */
export const MAX_SHARE = 3;
export const MAX_OPS = 12;

/**
 * Edible weight of what is left when part of a food is removed, as a share of
 * the whole. A large egg's 50 g is about 33 g white and 17 g yolk (USDA). A
 * part not listed keeps the whole weight; the user can correct the grams.
 */
export const PART_SHARE: Record<string, number> = {
  'egg white': 0.66,
  'egg whites': 0.66,
  'egg yolk': 0.34,
  'egg yolks': 0.34,
};

export interface PendingReplacement {
  /** Position in `items`, which holds the unreplaced row until the lookup succeeds. */
  at: number;
  name: string;
  name_en: string;
  grams: number;
}

export interface AdjustOutcome {
  /** Kept and changed rows, re-indexed from 0; rows left out are not here. */
  items: PreviewItem[];
  /** Names of the rows left out. */
  removed: string[];
  /** Names that matched no row, or more than one by a partial match. */
  unresolved: string[];
  /** Rows whose remaining part still needs a lookup. */
  replacements: PendingReplacement[];
  /** Rows whose grams changed, removed rows included. */
  changed: number;
}

/** The op list the router returned, validated; null when there is none to apply. */
export function mealAdjustOps(raw: unknown): MealAdjustOp[] | null {
  const items = (raw as { items?: unknown } | null | undefined)?.items;
  if (!Array.isArray(items) || items.length === 0 || items.length > MAX_OPS) return null;
  const ops: MealAdjustOp[] = [];
  for (const entry of items) {
    const name = typeof entry?.name === 'string' ? entry.name.trim().slice(0, 80) : '';
    if (!name) continue;
    const share = typeof entry.share === 'number' && Number.isFinite(entry.share) && entry.share >= 0 && entry.share <= MAX_SHARE ? entry.share : null;
    const grams = typeof entry.grams === 'number' && Number.isFinite(entry.grams) && entry.grams >= 1 && entry.grams <= 5000 ? entry.grams : null;
    const replaceEn = typeof entry.replace_en === 'string' && entry.replace_en.trim() ? entry.replace_en.trim().slice(0, 80) : null;
    const replaceName = typeof entry.replace_name === 'string' && entry.replace_name.trim() ? entry.replace_name.trim().slice(0, 80) : null;
    if (share == null && grams == null && !replaceEn) continue;
    ops.push({ name, share, grams, replace_en: replaceEn, replace_name: replaceName });
  }
  return ops.length ? ops : null;
}

/** Two words for the same food in another form: "egg"/"eggs", "яйце"/"яйця", "салат"/"салату"; not "salad"/"salmon". */
function sameWord(a: string, b: string): boolean {
  if (a.length < 3 || b.length < 3) return a === b;
  let common = 0;
  while (common < a.length && common < b.length && a[common] === b[common]) common += 1;
  return common >= Math.max(3, Math.min(a.length, b.length) - 1);
}

const words = (text: string) => text.split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/** Rows an op means: "*" every row; else exact names, else the one row whose name has every word of it. */
export function targetsFor(name: string, items: readonly PreviewItem[]): number[] {
  const n = normalizeName(name);
  if (n === '*' || n === '') return items.map((_, i) => i);
  const fields = (item: PreviewItem) => [item.name, item.name_en, item.food_name ?? ''].map(normalizeName).filter(Boolean);
  const exact = items.flatMap((item, i) => (fields(item).includes(n) ? [i] : []));
  if (exact.length || n.length < 3) return exact;
  const wanted = words(n);
  const partial = items.flatMap((item, i) =>
    fields(item).some((f) => wanted.every((w) => words(f).some((fw) => sameWord(w, fw)))) ? [i] : [],
  );
  return partial.length === 1 ? partial : [];
}

function scaleRow(row: PreviewItem, grams: number): PreviewItem {
  const macros = row.db_source === 'unmatched'
    ? { kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 }
    : row.per_100g
      ? itemMacros(row.per_100g, grams)
      : scaleMacros(row, row.grams, grams);
  const ratio = row.grams > 0 ? grams / row.grams : 1;
  const scaled = (g: number | undefined) => (g == null ? undefined : Math.max(1, Math.round(g * ratio)));
  return {
    ...row,
    grams,
    ...macros,
    presets: presetsFor(grams),
    grams_full: row.grams_full ?? row.grams,
    ...(row.grams_min != null ? { grams_min: scaled(row.grams_min) } : {}),
    ...(row.grams_max != null ? { grams_max: scaled(row.grams_max) } : {}),
    ...(row.grams_recommended != null ? { grams_recommended: scaled(row.grams_recommended) } : {}),
  };
}

/**
 * Apply the ops to the card's rows. Ops for "*" go first and ops naming a row
 * after them, so "half of each, but all of the salad" keeps the salad whole.
 */
export function applyMealAdjustments(rows: readonly PreviewItem[], ops: readonly MealAdjustOp[]): AdjustOutcome {
  const plan = new Map<number, MealAdjustOp>();
  const unresolved: string[] = [];
  // Grams for "*" are what was eaten of the whole dish ("3 spoons", "200 g of it"),
  // so they become that share of every row rather than every row at those grams.
  const dishGrams = rows.reduce((sum, r) => sum + Math.max(0, r.grams_full ?? r.grams), 0);
  const wholeDish = (o: MealAdjustOp): MealAdjustOp =>
    normalizeName(o.name) === '*' && o.grams != null && dishGrams > 0 ? { ...o, share: Math.min(MAX_SHARE, o.grams / dishGrams), grams: null } : o;
  const ordered = [...ops.filter((o) => normalizeName(o.name) === '*').map(wholeDish), ...ops.filter((o) => normalizeName(o.name) !== '*')];
  for (const op of ordered) {
    const targets = targetsFor(op.name, rows);
    if (targets.length === 0) {
      unresolved.push(op.name);
      continue;
    }
    for (const t of targets) plan.set(t, { ...(plan.get(t) ?? { name: op.name }), ...op, share: op.share ?? (op.grams == null ? plan.get(t)?.share : null) });
  }

  const items: PreviewItem[] = [];
  const removed: string[] = [];
  const replacements: PendingReplacement[] = [];
  let changed = 0;
  rows.forEach((row, i) => {
    const op = plan.get(i);
    if (!op) {
      items.push({ ...row, idx: items.length });
      return;
    }
    const whole = row.grams_full ?? row.grams;
    if (!(whole >= 1) && op.grams == null) {
      // A typed row nobody could weigh: a share of nothing is not a change.
      unresolved.push(row.name);
      items.push({ ...row, idx: items.length });
      return;
    }
    const eaten = op.grams != null ? op.grams : whole * (op.share ?? 1);
    // A small share keeps a small row (5 g of oil in 3 spoons is 0.8 g, not gone): only a share of 0 leaves a row out.
    const grams = eaten <= 0 ? 0 : eaten < 10 ? Math.max(0.1, Math.round(eaten * 10) / 10) : Math.round(eaten);
    if (grams <= 0) {
      removed.push(row.name);
      changed += 1;
      return;
    }
    if (grams !== row.grams) changed += 1;
    const at = items.length;
    items.push({ ...scaleRow(row, grams), idx: at });
    if (op.replace_en) {
      const part = PART_SHARE[normalizeName(op.replace_en)] ?? 1;
      replacements.push({ at, name: op.replace_name || op.replace_en, name_en: op.replace_en, grams: Math.max(1, Math.round(grams * part)) });
      changed += grams === row.grams ? 1 : 0;
    }
  });
  return { items, removed, unresolved, replacements, changed };
}

/** The meal's range and recommended figure from rows already on a card, at their own per-100 g footing. */
export function estimateFromRows(rows: readonly PreviewItem[]): MealEstimate | null {
  const counted: EstimatedItem[] = [];
  for (const row of rows) {
    if (row.db_source === 'unmatched' || !(row.grams > 0)) continue;
    const per100: Per100 = row.per_100g ?? {
      kcal_100g: (row.kcal * 100) / row.grams,
      protein_100g: (row.protein_g * 100) / row.grams,
      carbs_100g: (row.carbs_g * 100) / row.grams,
      fat_100g: (row.fat_g * 100) / row.grams,
    };
    const fallback = portionRange(row.grams, null, null, row.confidence);
    counted.push({
      per100,
      range: {
        grams: row.grams,
        grams_min: Math.min(row.grams_min ?? fallback.grams_min, row.grams),
        grams_max: Math.max(row.grams_max ?? fallback.grams_max, row.grams),
        grams_recommended: row.grams_recommended ?? fallback.grams_recommended,
      },
    });
  }
  return counted.length ? mealEstimate(counted) : null;
}

/* --------------------------------------------- the message sent with a photo */

const EVERYTHING = new RegExp(
  String.raw`(?<!\p{L})(?:each|every|everything|all|both|кажд\p{L}*|всё|все|всех|всего|оба|обоих|кожн\p{L}*|всі|усі|усе|всього|обидва|обох|każd\p{L}*|wszystk\p{L}*|oba|obu|obie|jede[nmrs]?|alle[mns]?|beide[n]?|kiekvien\p{L}*|visk\p{L}*|visų|visi|abu|fiecar\p{L}*|fiecăr\p{L}*|toate|ambele|ogni|ciascun\p{L}*|tutt[oiae]|entramb\p{L}*|chaque|tout|tous|toutes|cada|todos?|todas?|ambos|ambas|elk\p{L}*|ieder\p{L}*|varje|allt|alla|båda|hvert?|alt|begge|jokai\p{L}*|kaik\p{L}*|molem\p{L}*|tudo)(?!\p{L})`,
  'iu',
);

const HALF = new RegExp(
  String.raw`(?<!\p{L})(?:half|halves|половин\p{L}*|połow\p{L}*|pół|hälfte|halbe?\p{L}*|pusę|pusė|pusės|pusiau|jumătate|jumatate|metà|moitié|moitie|mitad|helft|halve|hälften|halva|halvdelen|halvt|puolet|puolikas|metade)(?!\p{L})`,
  'iu',
);

const PERCENT = /(\d{1,3}(?:[.,]\d+)?)\s?%/gu;

/**
 * The share of the whole meal a message says was eaten, read without a model:
 * one percentage ("50%") or a word for half, with `everything` true when the
 * message also says it is of every dish ("каждого", "each", "alle"). Two
 * different percentages, or none, give null — per-dish shares need the
 * follow-up message, where the router maps them to rows. `byWord` marks a
 * share said as "half": a bare percentage can be a question about the food
 * ("is it 30 % fat?"), a bare "half" with a photo of one thing rarely is.
 */
export function wholeMealShare(message: string): { share: number; everything: boolean; byWord: boolean } | null {
  const values = new Set<number>();
  for (const m of message.matchAll(PERCENT)) {
    const v = Number(m[1].replace(',', '.'));
    if (v > 0 && v <= 100) values.add(v);
  }
  let share: number | null = null;
  const byWord = values.size === 0 && HALF.test(message);
  if (values.size === 1) share = [...values][0] / 100;
  else if (byWord) share = 0.5;
  if (share == null || share === 1) return null;
  return { share, everything: EVERYTHING.test(message), byWord };
}

/* ------------------------------------- how much of the whole dish, in words */

/**
 * A spoonful of a cooked dish, counted as a heaped tablespoon, and a teaspoon
 * of it. Nothing on the card can weigh a spoon, so this is a convention Holo's
 * sentence states and the card's grams let the user correct.
 */
export const SPOON_G = { table: 20, tea: 6 } as const;
/** More spoons than this reads as a typo, not a portion. */
const MAX_SPOONS = 30;

const NUMBER_WORDS: Record<string, number> = {
  a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, couple: 2,
  один: 1, одна: 1, одну: 1, дві: 2, два: 2, три: 3, чотири: 4, "п'ять": 5, "п’ять": 5, шість: 6, сім: 7, вісім: 8, "дев'ять": 9, "дев’ять": 9, десять: 10, пару: 2,
  две: 2, четыре: 4, пять: 5, шесть: 6, семь: 7, восемь: 8, девять: 9,
  jedna: 1, jedną: 1, dwie: 2, dwa: 2, trzy: 3, cztery: 4, pięć: 5,
  ein: 1, eine: 1, einen: 1, zwei: 2, drei: 3, vier: 4, fünf: 5,
  viena: 1, vieną: 1, du: 2, dvi: 2, trys: 3, tris: 3, keturi: 4, keturis: 4, penki: 5, penkis: 5,
  un: 1, une: 1, una: 1, uno: 1, deux: 2, dos: 2, due: 2, trois: 3, tres: 3, tre: 3,
};

const SPOON_ADJECTIVE = String.raw`(?:heaped|heaping|level|full|big|large|small|столов\p{L}*|чайн\p{L}*|десертн\p{L}*|повн\p{L}*|полн\p{L}*|велик\p{L}*|маленьк\p{L}*|невелик\p{L}*|stołow\p{L}*|pełn\p{L}*|duż\p{L}*|volle[n]?|große[n]?|kleine[n]?|pilnus?|didel\p{L}*)\s+`;
const SPOON_WORD = String.raw`teaspoons?|tsp|tablespoons?|tbsp|spoonfuls?|spoons?|ложечк\p{L}*|ложк\p{L}*|ложок|ложек|łyżeczk\p{L}*|łyżk\p{L}*|łyżek|teelöffel|esslöffel|löffel|šaukštel\p{L}*|šaukšt\p{L}*|cuill[eè]re\p{L}*|cucharadit\p{L}*|cucharad\p{L}*|cuchar\p{L}*|cucchiain\p{L}*|cucchiai\p{L}*|cucchiaio|theelepel\p{L}*|eetlepel\p{L}*|lepel\p{L}*|tesked\p{L}*|matsked\p{L}*|sked\p{L}*|teskefuld|spiseskefuld|teelusik\p{L}*|ruokalusik\p{L}*|lusik\p{L}*|colher\p{L}*|lingurit\p{L}*|linguriț\p{L}*|lingur\p{L}*`;
const NUMBER = String.raw`\d{1,2}(?:[.,]5)?|${Object.keys(NUMBER_WORDS).sort((a, b) => b.length - a.length).join('|')}`;
const SPOONS = new RegExp(String.raw`(?<![\p{L}\p{N}])(${NUMBER})\s+(?:${SPOON_ADJECTIVE})?(${SPOON_WORD})(?!\p{L})`, 'iu');
const TEA = /tea|tsp|чайн|ложечк|łyżeczk|teelöffel|šaukštel|cucharadit|cucchiain|theelepel|tesked|teskefuld|teelusik|lingurit|linguriț/iu;

const DISH_GRAMS = /(?<![\p{L}\p{N}])(\d{1,4})\s?(?:g|gr|grams?|г|гр|грам\p{L}*|грамм\p{L}*|gram\p{L}*|gramm\p{L}*|gramos?|grammi|grammes?)(?!\p{L})/iu;

const QUARTER = /(?<!\p{L})(?:quarter|чверт\p{L}*|четверт\p{L}*|ćwier\p{L}*|viertel|ketvirt\p{L}*|quart|cuarto|quarto|kwart|fjärdedel\p{L}*|fjerdedel\p{L}*|neljännes\p{L}*|sfert\p{L}*)(?!\p{L})/iu;
const THIRD = /(?<!\p{L})(?:third|третин\p{L}*|треть|трети|третью|trzeci\p{L}*|drittel|trečdal\p{L}*|tiers|tercio|terzo|derde|tredjedel\p{L}*|kolmannes\p{L}*|terço|treime)(?!\p{L})/iu;

/** Words that say the amount is of this dish or of what was eaten: the dish, it, the meal, "I ate". */
const ABOUT_THE_DISH = new RegExp(
  String.raw`(?<!\p{L})(?:dish|plate|meal|bowl|portion|serving|it|this|that|whole|full|ate|eat|eaten|eating|had|страв\p{L}*|тарілк\p{L}*|миск\p{L}*|порці\p{L}*|цього|цієї|її|його|цілої|повної|всієї|усієї|всей|всего|całego|całej|ganze[nm]?|visos|viso|з['’ʼ]?ї\p{L}*|їв|їла|їли|блюд\p{L}*|тарелк\p{L}*|этого|этой|её|его|целой|полной|съе\p{L}*|ел|ела|dani\p{L}*|talerz\p{L}*|porcj\p{L}*|tego|tej|zjad\p{L}*|zjem|gericht\p{L}*|teller\p{L}*|davon|ganzen|gegessen|aß|patiekal\p{L}*|lėkšt\p{L}*|porcij\p{L}*|suvalg\p{L}*|valgiau|plat|assiette|mangé|plato|comí|piatto|mangiato|gerecht|bord|gegeten|maträtt\p{L}*|åt|retten|spiste|annoks\p{L}*|söin|prato|comi|farfuri\p{L}*|porți\p{L}*|mâncat)(?!\p{L})`,
  'iu',
);
/** A percentage next to one of these is about the food ("30 % fat"), not how much was eaten. */
const NUTRIENT = /(?<!\p{L})(?:fat|protein|carbs?|sugar|fibre|fiber|жир\p{L}*|білк\p{L}*|бiлк\p{L}*|вуглевод\p{L}*|цукр\p{L}*|белк\p{L}*|углевод\p{L}*|сахар\p{L}*|tłuszcz\p{L}*|białk\p{L}*|fett|eiweiß|zucker|riebal\p{L}*|baltym\p{L}*|grasa|grassi|graisse|vet|fett|rasva\p{L}*)(?!\p{L})/iu;

export interface DishPortion {
  /** Share of the whole dish; null when the amount is in grams. */
  share: number | null;
  /** Grams of the whole dish, spoons already counted as grams. */
  grams: number | null;
  /** How a spoon amount was counted, for Holo's sentence ("3 spoons ≈ 60 g…"). */
  said: string | null;
}

const OF_NEXT = /^[\s,]*(?:(?:of|from|з|із|зі|из|от|z|ze|von|aus|de|du|des|di|del|della|van|av|af|iš)\s+)?(?:(?:a|an|the|la|le|les|el|il|lo|die|der|das|den|het|een)\s+)?(\p{L}[\p{L}'’ʼ]*)/iu;
const AFTER_AMOUNT = /^(?:only|just|please|then|and|so|if|i|я|тільки|лише|только|лишь|и|і|та|а|tylko|nur|tik|seulement|solo|solamente|alleen|bara|kun|vain|apenas|doar)$/iu;

/** What follows an amount is this dish ("of it", "цієї страви", nothing), not another food ("of honey", "меду"). */
function amountOfTheDish(rest: string): boolean {
  const next = rest.match(OF_NEXT)?.[1];
  return !next || AFTER_AMOUNT.test(next) || ABOUT_THE_DISH.test(next) || EVERYTHING.test(next);
}

/** The text after the first match of a pattern, or null when it does not match. */
function after(message: string, pattern: RegExp): string | null {
  const m = message.match(pattern);
  return m?.index == null ? null : message.slice(m.index + m[0].length);
}

/**
 * How much of the whole dish a message says was eaten, read without a model:
 * spoons ("3 spoons", "три ложки", "2 tbsp") counted by SPOON_G, grams of the
 * dish ("200 g of it"), a quarter, a third, a half, or one percentage. Null
 * when it says none of these, or when the amount is of another food ("2
 * spoons of honey", "half an avocado").
 */
export function dishPortionFromText(message: string): DishPortion | null {
  const portion = readDishPortion(message);
  return portion && amountOfTheDish(portion.rest) ? portion.portion : null;
}

function readDishPortion(message: string): { portion: DishPortion; rest: string } | null {
  const spoon = message.match(SPOONS);
  if (spoon && spoon.index != null) {
    const said = spoon[1].toLowerCase();
    const count = NUMBER_WORDS[said] ?? Number(said.replace(',', '.'));
    if (count > 0 && count <= MAX_SPOONS) {
      const tea = TEA.test(spoon[0]);
      const each = tea ? SPOON_G.tea : SPOON_G.table;
      const grams = Math.round(count * each);
      const unit = tea ? 'teaspoon' : 'spoon';
      return {
        portion: { share: null, grams, said: `${count} ${unit}${count === 1 ? '' : 's'} ≈ ${grams} g (a ${tea ? 'teaspoon' : 'spoonful'} of a cooked dish counted as ${each} g)` },
        rest: message.slice(spoon.index + spoon[0].length),
      };
    }
  }
  const grams = message.match(DISH_GRAMS);
  if (grams && grams.index != null && ABOUT_THE_DISH.test(message)) {
    const g = Number(grams[1]);
    if (g >= 1 && g <= 5000) return { portion: { share: null, grams: g, said: null }, rest: message.slice(grams.index + grams[0].length) };
  }
  for (const [pattern, share] of [[QUARTER, 0.25], [THIRD, 1 / 3]] as const) {
    const rest = after(message, pattern);
    if (rest != null) return { portion: { share, grams: null, said: null }, rest };
  }
  const share = wholeMealShare(message);
  if (share && (share.byWord || !NUTRIENT.test(message))) {
    const rest = after(message, share.byWord ? HALF : /\d{1,3}(?:[.,]\d+)?\s?%/u) ?? '';
    return { portion: { share: share.share, grams: null, said: null }, rest };
  }
  return null;
}

const NAME_FILLER = new Set(['with', 'and', 'the', 'без', 'для', 'або', 'при', 'під', 'под', 'und', 'mit', 'avec', 'con', 'per', 'dla', 'bez']);

/** A word of some row's name is in the message ("half of the salad" on "Caesar salad"): the amount is that food's, for the router to map. */
function namesARow(message: string, rows: readonly PreviewItem[]): boolean {
  const said = words(normalizeName(message));
  return rows.some((row) =>
    [row.name, row.name_en, row.food_name ?? '']
      .map(normalizeName)
      .flatMap(words)
      .filter((w) => w.length >= 3 && !NAME_FILLER.has(w) && !ABOUT_THE_DISH.test(w))
      .some((w) => said.some((s) => sameWord(w, s))),
  );
}

/**
 * The change a message makes to the whole dish on a card — "3 spoons of this
 * dish", "if I ate half", "half of the full dish" — as one op for every row,
 * so no row is dropped and the share is of the full dish (`grams_full`). Null
 * when the amount names one of the card's foods ("half of the rice"), or when
 * a longer message never says it is about this dish or about eating.
 */
export function wholeDishOps(message: string, rows: readonly PreviewItem[]): { ops: MealAdjustOp[]; said: string | null } | null {
  const portion = dishPortionFromText(message);
  if (!portion || namesARow(message, rows)) return null;
  if (words(message).length > 4 && !ABOUT_THE_DISH.test(message) && !EVERYTHING.test(message)) return null;
  return { ops: [{ name: '*', share: portion.share, grams: portion.grams }], said: portion.said };
}
