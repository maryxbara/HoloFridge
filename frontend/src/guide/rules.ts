/**
 * Holo guide rules engine (A8, B5.9; Part C C3). Pure: no I/O, no clock of its
 * own, no AI.
 *
 * `pickCards(page, ctx)` returns every live candidate for a page, ranked by
 * priority (expiring → kcal / diet → favourites / budget → tips), after dropping
 * card types dismissed within 7 days. `pickCard` is its first element, with the
 * tip as fallback — the v1 contract. Every card names the widget it belongs to,
 * so a widget's Holo button shows only its own cards (≤ 3) and the header sheet
 * shows the page's (≤ 6). Verbatim mirror of `backend/src/guide/rules.ts` (the server copy is canon);
 * both copies run the same fixtures.
 *
 * Copy lives in i18n under `guide.<type>` — cards carry only a type and params.
 */

export type GuidePage = 'home' | 'recipes' | 'shopping' | 'profile' | 'kcal' | 'inventory';
export type Tier = 'free' | 'standard' | 'premium';
export type GuideWidget = 'fridge' | 'kcal' | 'activity' | 'shopping' | 'recipes' | 'meal_plan';

export type CardType =
  | 'expiring_recipe'
  | 'expiring_soon'
  | 'inventory_check'
  | 'past_date_review'
  | 'dinner_within_kcal'
  | 'protein_low'
  | 'photo_lunch'
  | 'cook_it_anyway'
  | 'pinned_suggestion'
  | 'favourite_restock'
  | 'budget_swap'
  | 'weekly_list'
  | 'slot_due'
  | 'slot_empty'
  | 'connect_health'
  | 'connect_kcal'
  | 'active_day_bigger_dinner'
  | 'evening_checkin'
  | 'tip';

export interface GuideItem {
  id: string;
  name: string;
  /** Days until expiry (negative = already past). null = no date. */
  daysToExpiry: number | null;
}

export interface PlanSlot {
  slot: 'breakfast' | 'lunch' | 'dinner';
  title: string | null;
  /** Minutes from now to the slot's usual time; negative when it has passed. */
  startsInMin: number;
  logged: boolean;
}

export interface GuideContext {
  tier: Tier;
  /** Local wall clock of the user. */
  now: { hour: number; weekday: number /* 0 = Sunday … 6 = Saturday */ };
  items: GuideItem[];
  /** Every product in the fridge, not only the dated ones. */
  itemCount?: number;
  kcalTarget: number | null;
  kcalEaten: number;
  /** Protein eaten today (g) and the target the goal implies (g); null = unknown. */
  proteinEaten?: number;
  proteinTarget?: number | null;
  /** True when a lunch meal exists today. */
  lunchLogged?: boolean;
  /** Today's meal plan slots (S21 fills; null until then). */
  planToday?: PlanSlot[] | null;
  /** A liked recipe 1–3 products away with at least one swap available (S10 fills). */
  likedRecipeSwap: { recipe_key: string; title: string; swaps: number } | null;
  /** Shopping: a favourite that is low or missing. */
  favouriteLow: { name: string } | null;
  /** Shopping: list total vs weekly budget, same currency. */
  listTotal: number | null;
  budget: number | null;
  /** Profile: features the plan includes but the user has not switched on. */
  featuresOff: ('health' | 'kcal')[];
  /** card_type → ISO dismissed_at */
  dismissals: Record<string, string>;
  /** ISO now, for the 7-day window. */
  nowIso: string;
  /** Pages the user switched the guide off for (three dismissals in a row). */
  pagesOff?: GuidePage[];
}

export interface Card {
  type: CardType;
  prio: number;
  page: GuidePage;
  params: Record<string, string | number>;
  /** The Home widget this card belongs to; null for page-only cards. */
  widget: GuideWidget | null;
  /** Where the action goes; i18n key suffix under `guide.opens`. */
  destination: 'recipe' | 'recipes' | 'inventory' | 'kcal' | 'camera' | 'shopping' | 'health' | 'plan' | 'profile' | 'none';
  /** Item ids the action should use (expiring recipe). */
  itemIds?: string[];
  /** Recipe cards offer "Next", which is not a dismissal. */
  hasNext?: boolean;
  /** The action can run in place (Add) instead of navigating. */
  inlineAction?: 'add_to_list';
}

export const DISMISS_DAYS = 7;
export const EXPIRY_WINDOW_DAYS = 3;
export const KCAL_CARD_HOUR = 15;
export const KCAL_CARD_SHARE = 0.4;
export const INVENTORY_CHECK_MIN = 15;
export const PROTEIN_CARD_HOUR = 13;
export const PROTEIN_CARD_SHARE = 0.35;
export const PHOTO_LUNCH_FROM = 11;
export const PHOTO_LUNCH_TO = 14;
export const SLOT_DUE_WINDOW_MIN = 60;
export const PAGE_OFF_PREFIX = 'page_off:';
export const DISMISSALS_TO_SWITCH_OFF = 3;
export const MAX_CARDS_PER_PAGE = 6;
export const MAX_CARDS_PER_WIDGET = 3;

const TIER_RANK: Record<Tier, number> = { free: 0, standard: 1, premium: 2 };

export function dismissedWithin(type: string, dismissals: Record<string, string>, nowIso: string, days = DISMISS_DAYS): boolean {
  const at = dismissals[type];
  if (!at) return false;
  const t = Date.parse(at);
  if (Number.isNaN(t)) return false;
  return Date.parse(nowIso) - t < days * 24 * 60 * 60 * 1000;
}

export function tipCard(page: GuidePage): Card {
  return { type: 'tip', prio: 9, page, params: { page }, widget: null, destination: 'none' };
}

/** Card types that belong to a page; a dismissal streak is counted over these. */
export const PAGE_CARD_TYPES: Record<GuidePage, CardType[]> = {
  home: ['expiring_recipe', 'inventory_check', 'past_date_review', 'dinner_within_kcal', 'protein_low', 'photo_lunch', 'cook_it_anyway', 'slot_due', 'slot_empty', 'favourite_restock', 'budget_swap'],
  recipes: ['pinned_suggestion', 'cook_it_anyway'],
  shopping: ['favourite_restock', 'budget_swap', 'weekly_list'],
  profile: ['connect_health', 'connect_kcal'],
  kcal: ['dinner_within_kcal', 'protein_low', 'photo_lunch', 'slot_due'],
  inventory: ['expiring_recipe', 'past_date_review'],
};

/** Which widget each card type speaks for (device-only activity cards included). */
export const CARD_WIDGET: Record<CardType, GuideWidget | null> = {
  expiring_recipe: 'fridge',
  expiring_soon: 'fridge',
  inventory_check: 'fridge',
  past_date_review: 'fridge',
  dinner_within_kcal: 'kcal',
  protein_low: 'kcal',
  photo_lunch: 'kcal',
  cook_it_anyway: 'recipes',
  pinned_suggestion: 'recipes',
  favourite_restock: 'shopping',
  budget_swap: 'shopping',
  weekly_list: 'shopping',
  slot_due: 'meal_plan',
  slot_empty: 'meal_plan',
  connect_health: 'activity',
  connect_kcal: 'kcal',
  active_day_bigger_dinner: 'activity',
  evening_checkin: null,
  tip: null,
};

/** Which Home widgets contribute candidates to a page. */
export const PAGE_WIDGETS: Record<GuidePage, GuideWidget[]> = {
  home: ['fridge', 'kcal', 'recipes', 'meal_plan', 'shopping'],
  recipes: ['recipes'],
  shopping: ['shopping'],
  profile: [],
  kcal: ['kcal', 'meal_plan'],
  inventory: ['fridge'],
};

function card(type: CardType, prio: number, page: GuidePage, destination: Card['destination'], params: Card['params'] = {}, extra: Partial<Card> = {}): Card {
  return { type, prio, page, params, widget: CARD_WIDGET[type], destination, ...extra };
}

/** Every live candidate for a page, best first; empty when the page is switched off. */
export function pickCards(page: GuidePage, ctx: GuideContext): Card[] {
  if (ctx.pagesOff?.includes(page) || dismissedWithin(`${PAGE_OFF_PREFIX}${page}`, ctx.dismissals, ctx.nowIso, 36500)) return [];

  const candidates: Card[] = [];
  const rank = TIER_RANK[ctx.tier] ?? 0;
  const widgets = PAGE_WIDGETS[page];

  // ── fridge ──────────────────────────────────────────────────────────────
  if (widgets.includes('fridge')) {
    const exp = ctx.items.filter((i) => i.daysToExpiry != null && i.daysToExpiry >= 0 && i.daysToExpiry <= EXPIRY_WINDOW_DAYS);
    if (exp.length >= 2) {
      candidates.push(card('expiring_recipe', 1, page, 'recipe', { count: exp.length, first: exp[0].name, second: exp[1].name }, { itemIds: exp.map((i) => i.id), hasNext: true }));
    }
    const past = ctx.items.filter((i) => i.daysToExpiry != null && i.daysToExpiry < 0);
    if (past.length >= 1) {
      candidates.push(card('past_date_review', 3, page, 'inventory', { count: past.length, first: past[0].name }, { itemIds: past.map((i) => i.id) }));
    }
    if ((ctx.itemCount ?? 0) >= INVENTORY_CHECK_MIN && page !== 'inventory') {
      candidates.push(card('inventory_check', 5, page, 'inventory', { count: ctx.itemCount as number }));
    }
  }

  // ── kcal ────────────────────────────────────────────────────────────────
  if (widgets.includes('kcal') && rank >= TIER_RANK.standard) {
    const hasTarget = ctx.kcalTarget != null && ctx.kcalTarget > 0;
    if (hasTarget && ctx.now.hour >= KCAL_CARD_HOUR && ctx.kcalEaten < KCAL_CARD_SHARE * (ctx.kcalTarget as number)) {
      const remaining = Math.max(0, Math.round((ctx.kcalTarget as number) - ctx.kcalEaten));
      candidates.push(card('dinner_within_kcal', 2, page, 'recipes', { remaining }, { hasNext: true }));
    }
    if (hasTarget && ctx.proteinTarget != null && ctx.proteinTarget > 0 && ctx.now.hour >= PROTEIN_CARD_HOUR && (ctx.proteinEaten ?? 0) < PROTEIN_CARD_SHARE * ctx.proteinTarget) {
      candidates.push(card('protein_low', 3, page, 'recipes', { eaten: Math.round(ctx.proteinEaten ?? 0), target: Math.round(ctx.proteinTarget) }));
    }
    if (rank >= TIER_RANK.premium && ctx.now.hour >= PHOTO_LUNCH_FROM && ctx.now.hour < PHOTO_LUNCH_TO && ctx.lunchLogged === false) {
      candidates.push(card('photo_lunch', 4, page, 'camera'));
    }
  }

  // ── recipes ─────────────────────────────────────────────────────────────
  if (widgets.includes('recipes')) {
    if (page === 'recipes' && rank >= TIER_RANK.premium) {
      candidates.push(card('pinned_suggestion', 1, page, 'recipe', {}, { hasNext: true }));
    }
    if (ctx.likedRecipeSwap && rank >= TIER_RANK.standard) {
      candidates.push(card('cook_it_anyway', 2, page, 'recipe', { recipe: ctx.likedRecipeSwap.title, recipe_key: ctx.likedRecipeSwap.recipe_key, swaps: ctx.likedRecipeSwap.swaps }));
    }
  }

  // ── meal plan ───────────────────────────────────────────────────────────
  if (widgets.includes('meal_plan') && ctx.planToday && rank >= TIER_RANK.premium) {
    const due = ctx.planToday.find((s) => s.title && !s.logged && s.startsInMin >= -SLOT_DUE_WINDOW_MIN && s.startsInMin <= SLOT_DUE_WINDOW_MIN);
    if (due) candidates.push(card('slot_due', 2, page, 'kcal', { slot: due.slot, title: due.title as string, minutes: Math.max(0, due.startsInMin) }));
    const empty = ctx.planToday.find((s) => !s.title && s.startsInMin > 0);
    if (empty && page !== 'kcal') candidates.push(card('slot_empty', 4, page, 'plan', { slot: empty.slot }));
  }

  // ── shopping ────────────────────────────────────────────────────────────
  if (widgets.includes('shopping')) {
    if (ctx.favouriteLow) candidates.push(card('favourite_restock', page === 'home' ? 4 : 3, page, 'shopping', { item: ctx.favouriteLow.name }, { inlineAction: 'add_to_list' }));
    if (ctx.listTotal != null && ctx.budget != null && ctx.budget > 0 && ctx.listTotal > ctx.budget) {
      candidates.push(card('budget_swap', page === 'home' ? 4 : 3, page, 'shopping', { over: Math.round((ctx.listTotal - ctx.budget) * 100) / 100 }));
    }
    if (page === 'shopping' && ctx.now.weekday === 6) candidates.push(card('weekly_list', 4, page, 'shopping'));
  }

  // ── profile ─────────────────────────────────────────────────────────────
  if (page === 'profile') {
    const f = ctx.featuresOff[0];
    if (f === 'health') candidates.push(card('connect_health', 4, page, 'health'));
    if (f === 'kcal') candidates.push(card('connect_kcal', 4, page, 'kcal'));
  }

  const live = candidates.filter((c) => !dismissedWithin(c.type, ctx.dismissals, ctx.nowIso));
  // Stable: priority first, then the order the rules pushed (expiring → kcal → … ).
  return live
    .map((c, i) => ({ c, i }))
    .sort((a, b) => a.c.prio - b.c.prio || a.i - b.i)
    .map(({ c }) => c)
    .slice(0, MAX_CARDS_PER_PAGE);
}

/** v1 contract: the single best card, or the tip when no data rule fires. */
export function pickCard(page: GuidePage, ctx: GuideContext): Card | null {
  if (ctx.pagesOff?.includes(page) || dismissedWithin(`${PAGE_OFF_PREFIX}${page}`, ctx.dismissals, ctx.nowIso, 36500)) return null;
  const cards = pickCards(page, ctx);
  if (cards.length === 0) return dismissedWithin('tip', ctx.dismissals, ctx.nowIso) ? null : tipCard(page);
  return cards[0];
}

/** The cards a widget's Holo button shows: its own, best first, at most three. */
export function cardsForWidget(cards: readonly Card[], widget: GuideWidget): Card[] {
  return cards.filter((c) => c.widget === widget).slice(0, MAX_CARDS_PER_WIDGET);
}

/** Days from `today` (YYYY-MM-DD) to an ISO date; null when there is no date. */
export function daysToExpiry(expiration: string | null | undefined, today: string): number | null {
  if (!expiration) return null;
  const a = Date.parse(`${expiration.slice(0, 10)}T00:00:00Z`);
  const b = Date.parse(`${today}T00:00:00Z`);
  if (Number.isNaN(a) || Number.isNaN(b)) return null;
  return Math.round((a - b) / 86400000);
}

/** True when the dismissals of this page's card types in the window reach the streak. */
export function pageShouldSwitchOff(page: GuidePage, dismissals: Record<string, string>, nowIso: string): boolean {
  const n = PAGE_CARD_TYPES[page].filter((t) => dismissedWithin(t, dismissals, nowIso)).length;
  return n >= DISMISSALS_TO_SWITCH_OFF;
}
