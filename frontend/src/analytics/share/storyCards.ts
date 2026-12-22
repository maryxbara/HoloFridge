/**
 * The share stories behind the report's Share (12 Oct; mockups
 * `docs/shares/stories-15-languages*` v1 personality, v2 statement, v3 my
 * plate, v4 before and after, v5 challenge, and `more-ideas` n1 fridge
 * snapshot, n2 week of dinners, n3 Holo says, n4 badge, n5 haul, n6 today's
 * plate). Each story is a 9:16 picture the person can post or save, and every
 * story is theirs: the products they used, the recipes they cooked, what is in
 * their fridge tonight, their plate, their badge — never a generic sentence.
 * Every number on it is one the app already shows, so the picture never says
 * more than the pages do.
 *
 * Pure: `buildStoryCards` turns the computed analytics plus a few on-device
 * extras (fridge items, today's plate, the latest badge) into card models
 * whose words are i18n keys with the names and numbers as params. Which
 * stories appear depends on the records — a story without its data is simply
 * not offered; Holo's own line is always there.
 */

import type { Analytics, AreaNumbers, ProductLine, RecipeLine } from '../summary';
import type { ReportAnswers, ReportGoal } from '../useAnalyticsPrefs';
import type { Line } from '../report';
import type { AnalyticsFormat } from '../useAnalyticsFormat';

export type StoryScheme = 'light' | 'dark';

/** How many names a story shows before "+N". */
export const STORY_NAMES = 3;
export const FRIDGE_TILES = 6;
export const DINNER_ROWS = 7;
export const HAUL_CHIPS = 6;

export interface StoryFridgeItem {
  name: string;
  /** The stored emoji (a Holo asset id or a glyph) or null; the view resolves it like every product icon. */
  emoji: string | null;
  /** "200 g", "3 pcs"; empty when not known. */
  amount: string;
}

export interface StoryPlate {
  kcal: number;
  target: number | null;
  proteinG: number;
  carbsG: number;
  fatG: number;
  /** The latest meal's photo (a recipe meal) or null. */
  photo: string | null;
  /** Names of what was eaten, latest first. */
  items: string[];
}

export interface StoryBadge {
  key: string;
  icon: string;
  rim: string;
  rarity: 'common' | 'rare' | 'secret';
}

/** What the share page reads from the device beyond the report itself. */
export interface StoryExtras {
  /** Fridge items, use-first first. */
  fridge: StoryFridgeItem[];
  /** Today's logged day; null without meals (or without Kcal). */
  plate: StoryPlate | null;
  /** The latest badge earned; null with none. */
  badge: StoryBadge | null;
  /** Today's civil date; `zeroWasteDays` counts up to it. */
  today: string;
}

export const EMPTY_EXTRAS: StoryExtras = { fridge: [], plate: null, badge: null, today: '' };

export interface StatementCard {
  kind: 'statement';
  goal: ReportGoal;
  eyebrow: Line;
  /** Three lines of one sentence; `big` carries the number and is the accented line. */
  top: Line;
  big: Line;
  bottom: Line;
  sub: Line | null;
  /** The products or recipes behind the number, strongest first. */
  names: string[];
  /** For recipe names, the recipe id behind each one (same order), so the view can name it in the app language. */
  recipeIds?: string[];
  more: number;
  holoLine: Line;
}

export interface BeforeAfterRow {
  key: 'wasted' | 'cooked';
  label: Line;
  before: number;
  after: number;
}

export interface BeforeAfterCard {
  kind: 'beforeAfter';
  eyebrow: Line;
  title: Line;
  beforeLabel: Line;
  afterLabel: Line;
  rows: BeforeAfterRow[];
  holoLine: Line;
}

export type KitchenType = 'calm' | 'chef' | 'list' | 'steady' | 'fresh';

export interface KitchenTypeCard {
  kind: 'kitchenType';
  type: KitchenType;
  eyebrow: Line;
  title: Line;
  body: Line;
  pills: Line[];
  /** "Most used: Feta, Spinach, Tomatoes" — null when nothing was used. */
  mostUsed: Line | null;
  footer: Line;
}

export interface HoloSaysCard {
  kind: 'holoSays';
  /** The report's headline, the same words the page shows. */
  text: string;
  caption: Line;
}

/** v3 — the latest recipe cooked, with its photo. */
export interface FromFridgeCard {
  kind: 'fromFridge';
  eyebrow: Line;
  recipeId: string;
  name: string;
  tiles: { key: 'servings' | 'usedInTime' | 'bought'; value: number; label: Line }[];
  holoLine: Line;
}

export interface DinnerRow {
  recipeId: string;
  /** "Mon" for a week, "6 Oct" otherwise. */
  day: string;
  name: string;
  fromFridge: boolean;
}

/** n2 — the recipes cooked this period, newest last. */
export interface DinnersCard {
  kind: 'dinners';
  eyebrow: Line;
  rows: DinnerRow[];
  holoLine: Line;
}

/** n5 — what came home this period. */
export interface HaulCard {
  kind: 'haul';
  eyebrow: Line;
  /** Formatted money or null when nothing had a price. */
  spent: string | null;
  spentLabel: Line;
  bought: Line;
  fromList: Line | null;
  /** Product names; the view draws each one's Holo emoji from the name. */
  chips: string[];
  more: number;
  holoLine: Line;
}

/** n6 — today's plate: kcal of target, the three macros, the latest photo. */
export interface PlateCard {
  kind: 'plate';
  eyebrow: Line;
  photo: string | null;
  kcal: string;
  ofTarget: Line | null;
  macros: { key: 'protein' | 'carbs' | 'fat'; grams: number; label: Line; share: number }[];
  items: string[];
  holoLine: Line;
}

/** n1 — what is in the fridge tonight. */
export interface FridgeCard {
  kind: 'fridge';
  eyebrow: Line;
  items: StoryFridgeItem[];
  holoLine: Line;
}

/** n4 — the latest badge earned. */
export interface BadgeCard {
  kind: 'badge';
  eyebrow: Line;
  badge: StoryBadge;
  rarity: Line;
  title: Line;
  body: Line;
  footer: Line;
}

/** v5 — the zero-waste run: days in a row without anything thrown away. */
export interface ChallengeCard {
  kind: 'challenge';
  eyebrow: Line;
  title: Line;
  day: number;
  total: number;
  body: Line;
  invite: Line;
}

export type StoryCard = StatementCard | FromFridgeCard | PlateCard | BeforeAfterCard | DinnersCard | HaulCard | FridgeCard | KitchenTypeCard | ChallengeCard | BadgeCard | HoloSaysCard;

const K = 'analytics.share';

const STATEMENT_ORDER: readonly ReportGoal[] = ['waste', 'cook', 'spend', 'balanced'];

type Fmt = Pick<AnalyticsFormat, 'money' | 'name' | 'kcal' | 'weekday' | 'dayMonth'>;

/* --------------------------------------------------------------- names */

/** The products behind a number, most often first, as the person sees them. */
function productNames(items: readonly ProductLine[], fmt: Fmt, limit = STORY_NAMES): { names: string[]; more: number } {
  const sorted = [...items].sort((x, y) => y.count - x.count || y.lastDate.localeCompare(x.lastDate));
  return { names: sorted.slice(0, limit).map((p) => fmt.name(p.name)), more: Math.max(0, sorted.length - limit) };
}

/**
 * Distinct recipes, newest first, with their ids. One recipe cooked in two
 * languages keeps one chip: they are told apart by id, by name only without one.
 */
function recipeNames(cooks: readonly RecipeLine[], limit = STORY_NAMES): { names: string[]; recipeIds: string[]; more: number } {
  const seen = new Set<string>();
  const picked: RecipeLine[] = [];
  for (const c of cooks) {
    const key = c.id || `name:${c.name}`;
    if (seen.has(key)) continue;
    seen.add(key);
    picked.push(c);
  }
  const shown = picked.slice(0, limit);
  return { names: shown.map((c) => c.name), recipeIds: shown.map((c) => c.id), more: Math.max(0, picked.length - limit) };
}

/* ------------------------------------------------------------- statement */

function statementFor(goal: ReportGoal, cur: AreaNumbers, fmt: Fmt): Pick<StatementCard, 'top' | 'big' | 'bottom' | 'sub' | 'names' | 'recipeIds' | 'more'> | null {
  switch (goal) {
    case 'waste': {
      if (cur.fridge.used === 0 || cur.fridge.usedPct == null) return null;
      const pct = cur.fridge.usedPct;
      return {
        top: { key: `${K}.statement.waste.top` },
        big: { key: `${K}.statement.waste.big`, params: { count: cur.fridge.used } },
        bottom: { key: `${K}.statement.waste.bottom` },
        sub: cur.fridge.savedBase != null ? { key: `${K}.statement.waste.subMoney`, params: { pct, money: fmt.money(cur.fridge.savedBase) } } : { key: `${K}.statement.waste.sub`, params: { pct } },
        ...productNames(cur.fridge.usedItems, fmt),
      };
    }
    case 'cook': {
      if (cur.recipes.cooked === 0) return null;
      return {
        top: { key: `${K}.statement.cook.top` },
        big: { key: `${K}.statement.cook.big`, params: { count: cur.recipes.cooked } },
        bottom: { key: `${K}.statement.cook.bottom` },
        sub: cur.fridge.used > 0 ? { key: `${K}.statement.cook.sub`, params: { count: cur.fridge.used } } : null,
        ...recipeNames(cur.recipes.cooks),
      };
    }
    case 'spend': {
      if (cur.shopping.bought === 0) return null;
      const names = productNames(cur.shopping.products, fmt);
      if (cur.shopping.spentBase == null) {
        return {
          top: { key: `${K}.statement.bought.top` },
          big: { key: `${K}.statement.bought.big`, params: { count: cur.shopping.bought } },
          bottom: { key: `${K}.statement.bought.bottom` },
          sub: null,
          ...names,
        };
      }
      return {
        top: { key: `${K}.statement.spend.top` },
        big: { key: `${K}.statement.spend.big`, params: { money: fmt.money(cur.shopping.spentBase) } },
        bottom: { key: `${K}.statement.spend.bottom`, params: { count: cur.shopping.bought } },
        sub: cur.shopping.fromList != null ? { key: `${K}.statement.spend.sub`, params: { count: cur.shopping.fromList } } : null,
        ...names,
      };
    }
    case 'balanced': {
      const k = cur.kcal;
      if (k.status !== 'ready' || k.loggedDays === 0 || !k.target) return null;
      return {
        top: { key: `${K}.statement.balanced.top` },
        big: { key: `${K}.statement.balanced.big`, params: { n: k.daysOnTrack, total: k.loggedDays } },
        bottom: { key: `${K}.statement.balanced.bottom` },
        sub: k.average != null ? { key: `${K}.statement.balanced.sub`, params: { kcal: fmt.kcal(k.average) } } : null,
        names: [],
        more: 0,
      };
    }
  }
}

/** The first goal with something to say: the person's own goals first, then the rest. */
export function statementCard(a: Analytics, answers: ReportAnswers, fmt: Fmt): StatementCard | null {
  const goals = [...answers.goals, ...STATEMENT_ORDER.filter((g) => !answers.goals.includes(g))];
  for (const goal of goals) {
    const lines = statementFor(goal, a.current, fmt);
    if (lines) return { kind: 'statement', goal, eyebrow: { key: `analytics.report.thisPeriod.${a.period}` }, ...lines, holoLine: { key: `${K}.holoLine` } };
  }
  return null;
}

/* ----------------------------------------------------------- from fridge */

/** The latest recipe cooked this period, with the period's fridge and shop counts beside it. */
export function fromFridgeCard(a: Analytics, extras: StoryExtras): FromFridgeCard | null {
  const cur = a.current;
  const latest = cur.recipes.cooks[0];
  if (!latest) return null;
  const tonight = latest.date === extras.today;
  return {
    kind: 'fromFridge',
    eyebrow: { key: `${K}.fromFridge.${tonight ? 'tonight' : 'latest'}` },
    recipeId: latest.id,
    name: latest.name,
    tiles: [
      { key: 'servings', value: latest.servings, label: { key: `${K}.fromFridge.servings`, params: { count: latest.servings } } },
      { key: 'usedInTime', value: cur.fridge.used, label: { key: `${K}.fromFridge.usedInTime` } },
      { key: 'bought', value: cur.shopping.bought, label: { key: `${K}.fromFridge.bought` } },
    ],
    holoLine: { key: `${K}.fromFridge.line.${latest.fromFridge === false ? 'home' : 'fridge'}` },
  };
}

/* --------------------------------------------------------------- dinners */

/** The recipes cooked this period, oldest first, at most seven; needs two or more. */
export function dinnersCard(a: Analytics, fmt: Fmt): DinnersCard | null {
  const cooks = a.current.recipes.cooks;
  if (cooks.length < 2) return null;
  const rows = [...cooks]
    .slice(0, DINNER_ROWS)
    .reverse()
    .map((c) => ({ recipeId: c.id, day: a.period === 'week' ? fmt.weekday(c.date) : fmt.dayMonth(c.date), name: c.name, fromFridge: c.fromFridge === true }));
  const fromFridge = a.current.recipes.fromFridge;
  return {
    kind: 'dinners',
    eyebrow: { key: `${K}.dinners.eyebrow.${a.period}` },
    rows,
    holoLine: fromFridge != null && fromFridge > 0 ? { key: `${K}.dinners.line.fridge`, params: { count: fromFridge } } : { key: `${K}.dinners.line.planned`, params: { count: cooks.length } },
  };
}

/* ------------------------------------------------------------------ haul */

/** What came home this period: the money, the count, the list share and the products themselves. */
export function haulCard(a: Analytics, fmt: Fmt): HaulCard | null {
  const s = a.current.shopping;
  if (s.bought < 2) return null;
  const { names, more } = productNames(s.products, fmt, HAUL_CHIPS);
  const calm = s.fromList != null && s.bought > 0 && s.fromList / s.bought >= 0.7;
  return {
    kind: 'haul',
    eyebrow: { key: `${K}.haul.eyebrow.${a.period}` },
    spent: s.spentBase != null ? fmt.money(s.spentBase) : null,
    spentLabel: { key: `${K}.haul.spent` },
    bought: { key: `${K}.haul.bought`, params: { count: s.bought } },
    fromList: s.fromList != null ? { key: `${K}.haul.fromList`, params: { count: s.fromList } } : null,
    chips: names,
    more,
    holoLine: { key: `${K}.haul.line.${calm ? 'calm' : 'home'}` },
  };
}

/* ----------------------------------------------------------------- plate */

/** Today's plate from the Kcal day on the device; needs at least one meal and the Kcal area. */
export function plateCard(a: Analytics, extras: StoryExtras, fmt: Fmt): PlateCard | null {
  const plate = extras.plate;
  if (!plate || a.current.kcal.status !== 'ready' || plate.kcal <= 0) return null;
  const total = plate.proteinG * 4 + plate.carbsG * 4 + plate.fatG * 9;
  const share = (g: number, perG: number) => (total > 0 ? Math.round(((g * perG) / total) * 100) : 0);
  const onTarget = plate.target != null && plate.kcal <= plate.target;
  return {
    kind: 'plate',
    eyebrow: { key: `${K}.plate.eyebrow` },
    photo: plate.photo,
    kcal: fmt.kcal(plate.kcal),
    ofTarget: plate.target != null ? { key: `${K}.plate.ofTarget`, params: { kcal: fmt.kcal(plate.target) } } : null,
    macros: [
      { key: 'protein', grams: Math.round(plate.proteinG), label: { key: `${K}.plate.protein` }, share: share(plate.proteinG, 4) },
      { key: 'carbs', grams: Math.round(plate.carbsG), label: { key: `${K}.plate.carbs` }, share: share(plate.carbsG, 4) },
      { key: 'fat', grams: Math.round(plate.fatG), label: { key: `${K}.plate.fat` }, share: share(plate.fatG, 9) },
    ],
    items: plate.items.slice(0, STORY_NAMES),
    holoLine: { key: `${K}.plate.line.${onTarget ? 'onTarget' : 'logged'}` },
  };
}

/* ---------------------------------------------------------------- fridge */

/** What is in the fridge tonight, use-first first; needs three items. */
export function fridgeCard(extras: StoryExtras): FridgeCard | null {
  const items = extras.fridge.slice(0, FRIDGE_TILES);
  if (items.length < 3) return null;
  return {
    kind: 'fridge',
    eyebrow: { key: `${K}.fridge.eyebrow` },
    items,
    holoLine: { key: `${K}.fridge.line`, params: { first: items[0].name, second: items[1].name } },
  };
}

/* ----------------------------------------------------------------- badge */

export function badgeCard(extras: StoryExtras): BadgeCard | null {
  const badge = extras.badge;
  if (!badge) return null;
  return {
    kind: 'badge',
    eyebrow: { key: `${K}.badge.eyebrow` },
    badge,
    rarity: { key: `achievementsV2.rarity.${badge.rarity}` },
    title: { key: `achievementsV2.badges.${badge.key}.title` },
    body: { key: `achievementsV2.badges.${badge.key}.earned` },
    footer: { key: `${K}.badge.footer` },
  };
}

/* ------------------------------------------------------------- challenge */

/** Days in a row up to today with nothing thrown away, capped at the period. */
export function zeroWasteDays(a: Analytics, today: string): number {
  const days = a.range.days;
  const wasted = a.current.fridge.wastedItems;
  if (!wasted.length) return days;
  if (!today) return 0;
  const last = wasted.reduce((max, w) => (w.lastDate > max ? w.lastDate : max), '');
  const diff = Math.round((Date.parse(today) - Date.parse(last)) / 86_400_000);
  return Math.max(0, Math.min(days, diff));
}

/** The zero-waste run this period; needs two days or more and some records to count. */
export function challengeCard(a: Analytics, extras: StoryExtras): ChallengeCard | null {
  if (!a.current.hasData) return null;
  const day = zeroWasteDays(a, extras.today);
  if (day < 2) return null;
  const total = a.range.days;
  return {
    kind: 'challenge',
    eyebrow: { key: `${K}.challenge.eyebrow` },
    title: { key: `${K}.challenge.title.${a.period}`, params: { day, total } },
    day,
    total,
    body: { key: `${K}.challenge.body.${day >= total ? 'done' : 'going'}` },
    invite: { key: `${K}.challenge.invite.${a.period}` },
  };
}

/* -------------------------------------------------------- before / after */

export function beforeAfterCard(a: Analytics, answers: ReportAnswers): BeforeAfterCard | null {
  if (!answers.compare || !a.previous.hasData || !a.current.hasData) return null;
  const prev = a.previous;
  const cur = a.current;
  const lessWaste = cur.fridge.wasted < prev.fridge.wasted;
  const moreCooking = cur.recipes.cooked > prev.recipes.cooked;
  const line = lessWaste && moreCooking ? 'both' : lessWaste ? 'waste' : moreCooking ? 'cook' : 'same';
  return {
    kind: 'beforeAfter',
    eyebrow: { key: `${K}.beforeAfter.eyebrow` },
    title: { key: `${K}.beforeAfter.title.${a.period}` },
    beforeLabel: { key: `analytics.report.legend.last.${a.period}` },
    afterLabel: { key: `analytics.report.legend.this.${a.period}` },
    rows: [
      { key: 'wasted', label: { key: `${K}.beforeAfter.wasted` }, before: prev.fridge.wasted, after: cur.fridge.wasted },
      { key: 'cooked', label: { key: `${K}.beforeAfter.cooked` }, before: prev.recipes.cooked, after: cur.recipes.cooked },
    ],
    holoLine: { key: `${K}.beforeAfter.line.${line}` },
  };
}

/* ---------------------------------------------------------- kitchen type */

/** The kitchen type the current numbers describe; null with no records at all. */
export function kitchenType(a: Analytics): KitchenType | null {
  const cur = a.current;
  if (!cur.hasData) return null;
  const perWeek = (n: number) => (n * 7) / Math.max(1, a.range.days);
  if (cur.fridge.usedPct != null && cur.fridge.usedPct >= 80 && cur.fridge.used >= 3) return 'calm';
  if (perWeek(cur.recipes.cooked) >= 3) return 'chef';
  if (cur.shopping.fromList != null && cur.shopping.bought >= 3 && cur.shopping.fromList / cur.shopping.bought >= 0.7) return 'list';
  const k = cur.kcal;
  if (k.status === 'ready' && k.target && k.loggedDays >= 3 && k.daysOnTrack / k.loggedDays >= 0.7) return 'steady';
  return 'fresh';
}

/** Up to two facts for the pills under the type, the strongest first. */
export function kitchenPills(cur: AreaNumbers): Line[] {
  const pills: Line[] = [];
  if (cur.fridge.used > 0) pills.push({ key: `${K}.pills.usedInTime`, params: { count: cur.fridge.used } });
  if (cur.recipes.cooked > 0) pills.push({ key: `${K}.pills.cooked`, params: { count: cur.recipes.cooked } });
  if (cur.shopping.fromList != null && cur.shopping.fromList > 0) pills.push({ key: `${K}.pills.fromList`, params: { count: cur.shopping.fromList } });
  if (cur.kcal.status === 'ready' && cur.kcal.daysOnTrack > 0) pills.push({ key: `${K}.pills.balancedDays`, params: { count: cur.kcal.daysOnTrack } });
  if (cur.shopping.bought > 0) pills.push({ key: `${K}.pills.bought`, params: { count: cur.shopping.bought } });
  return pills.slice(0, 2);
}

export function kitchenTypeCard(a: Analytics, fmt: Fmt): KitchenTypeCard | null {
  const type = kitchenType(a);
  if (!type) return null;
  const { names } = productNames(a.current.fridge.usedItems, fmt);
  return {
    kind: 'kitchenType',
    type,
    eyebrow: { key: `${K}.kitchenType.eyebrow` },
    title: { key: `${K}.kitchenType.${type}.title` },
    body: { key: `${K}.kitchenType.${type}.body` },
    pills: kitchenPills(a.current),
    mostUsed: names.length ? { key: `${K}.kitchenType.mostUsed`, params: { names: names.join(', ') } } : null,
    footer: { key: `${K}.kitchenType.yours` },
  };
}

/* ------------------------------------------------------------- holo says */

export function holoSaysCard(headline: string): HoloSaysCard {
  return { kind: 'holoSays', text: headline, caption: { key: `${K}.holoSays.caption` } };
}

/* ----------------------------------------------------------------- all */

export interface StoryInput {
  answers: ReportAnswers;
  headline: string;
  fmt: Fmt;
  extras: StoryExtras;
}

/**
 * Every story this report and this device can back, in the order the person
 * scrolls them: the statement first, then the pictures of their own kitchen,
 * the comparison and the lists, the type, the run, the badge, Holo's line.
 */
export function buildStoryCards(a: Analytics, input: StoryInput): StoryCard[] {
  const { answers, headline, fmt, extras } = input;
  const candidates: (StoryCard | null)[] = [
    statementCard(a, answers, fmt),
    fromFridgeCard(a, extras),
    plateCard(a, extras, fmt),
    beforeAfterCard(a, answers),
    dinnersCard(a, fmt),
    haulCard(a, fmt),
    fridgeCard(extras),
    kitchenTypeCard(a, fmt),
    challengeCard(a, extras),
    badgeCard(extras),
    holoSaysCard(headline),
  ];
  return candidates.filter((c): c is StoryCard => c != null);
}

/** A stable file name for the saved picture: "holo-statement-2026-10-06-2026-10-12". */
export function storyFileName(card: StoryCard, a: Analytics): string {
  return `holo-${card.kind.toLowerCase()}-${a.range.fromDate}-${a.range.toDate}`;
}
