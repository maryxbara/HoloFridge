/**
 * S19 — Holo topic chats. Pure tables and builders; no network, no model.
 *
 * Four cards (Fridge & food, Dieting, Meal plan, Shopping) and three chips
 * (Activity, Budget, Family). Each topic opens a chat with a status line, a
 * deterministic context line and four suggested questions. Nothing here calls
 * the model: the first AI request happens when the user taps a question or
 * types.
 *
 * Health data stays on the phone. No activity value is ever sent: the two
 * questions about today's movement (`onDevice`) are answered here from the
 * on-device activity cache, without a request, and every other Activity
 * question goes to the model with the topic only.
 */

export const CARD_TOPICS = ['fridge', 'dieting', 'meal_plan', 'shopping'] as const;
export const CHIP_TOPICS = ['activity', 'budget', 'family'] as const;
export type CardTopic = (typeof CARD_TOPICS)[number];
export type ChipTopic = (typeof CHIP_TOPICS)[number];
export type ChatTopic = CardTopic | ChipTopic;

export function isChatTopic(value: unknown): value is ChatTopic {
  return (
    typeof value === 'string' &&
    ((CARD_TOPICS as readonly string[]).includes(value) || (CHIP_TOPICS as readonly string[]).includes(value))
  );
}

export interface TopicQuestion {
  /** i18n leaf under `holoTopics.questions.<topic>.` */
  key: string;
  /** Activity topic only: answered on the phone from today's activity (`onDeviceAnswer`); nothing is sent. */
  onDevice?: boolean;
  /** The topic whose question this is, when another topic offers it too. */
  from?: ChatTopic;
  /** Only the model answers it, so only Premium is offered it. */
  model?: boolean;
  /** Offered to Premium only, though the phone answers it. */
  premium?: boolean;
}

export const TOPIC_QUESTIONS: Record<ChatTopic, readonly TopicQuestion[]> = {
  fridge: [{ key: 'use_first' }, { key: 'cook_tonight' }, { key: 'storage', model: true }, { key: 'low_on' }],
  dieting: [{ key: 'fits', model: true }, { key: 'lighter', model: true }, { key: 'protein', model: true }, { key: 'snack', model: true }],
  meal_plan: [{ key: 'week' }, { key: 'swap', model: true }, { key: 'shop' }, { key: 'prep', model: true }],
  activity: [
    { key: 'moved', onDevice: true, premium: true },
    { key: 'eat_more', onDevice: true, premium: true },
    { key: 'walk', model: true },
    { key: 'rest_day', model: true },
  ],
  shopping: [{ key: 'missing' }, { key: 'usual' }, { key: 'tonight' }, { key: 'sections' }],
  budget: [{ key: 'cheapest', model: true }, { key: 'swaps', model: true }, { key: 'under', model: true }, { key: 'waste' }],
  family: [{ key: 'kids', model: true }, { key: 'portions', model: true }, { key: 'batch', model: true }, { key: 'everyone', model: true }],
};

/** Offered ahead of a topic's own four. */
const LEAD_QUESTIONS: Partial<Record<ChatTopic, readonly TopicQuestion[]>> = {
  dieting: [{ key: 'left' }],
};

/**
 * Other topics' questions a topic offers when one of its own does not apply:
 * a topic narrows how Holo answers, not what it can see.
 */
const BORROWED_QUESTIONS: Record<ChatTopic, readonly TopicQuestion[]> = {
  fridge: [{ key: 'sections', from: 'shopping' }, { key: 'missing', from: 'shopping' }],
  dieting: [{ key: 'week', from: 'meal_plan' }],
  meal_plan: [{ key: 'tonight', from: 'shopping' }],
  activity: [],
  shopping: [{ key: 'low_on', from: 'fridge' }, { key: 'cook_tonight', from: 'fridge' }],
  budget: [{ key: 'sections', from: 'shopping' }, { key: 'use_first', from: 'fridge' }],
  family: [{ key: 'week', from: 'meal_plan' }],
};

export const VISIBLE_QUESTIONS_MAX = 4;

/** `${topic}.${key}`: what the server is told was tapped, and the label's i18n path. */
export function suggestionKey(topic: ChatTopic, question: TopicQuestion): string {
  return `${question.from ?? topic}.${question.key}`;
}

export function questionLabelKey(topic: ChatTopic, question: TopicQuestion): string {
  return `holoTopics.questions.${suggestionKey(topic, question)}`;
}

/**
 * Whether the question has something to answer with. Only data the app knows
 * to be empty hides one: a list that has not been loaded yet is not an empty
 * list, so its questions stay.
 */
function answerable(key: string, f: TopicFacts): boolean {
  const fridgeKnownEmpty = f.inventoryCount === 0;
  const listKnownEmpty = f.shoppingKnown === true && (f.shoppingCount ?? 0) === 0;
  switch (key) {
    case 'fridge.use_first':
    case 'fridge.cook_tonight':
    case 'fridge.storage':
    case 'fridge.low_on':
    case 'dieting.protein':
    case 'budget.cheapest':
    case 'budget.waste':
      return !fridgeKnownEmpty;
    case 'shopping.sections':
    case 'budget.swaps':
      return !listKnownEmpty;
    case 'shopping.usual':
      return f.hasUsuals !== false;
    case 'dieting.left':
    case 'dieting.fits':
      return !!f.kcalTarget;
    default:
      return true;
  }
}

/** The suggested questions to show: answerable ones first-come, at most four. */
export function visibleQuestions(topic: ChatTopic, f: TopicFacts, options: { isPremium: boolean }): TopicQuestion[] {
  const candidates = [...(LEAD_QUESTIONS[topic] ?? []), ...TOPIC_QUESTIONS[topic], ...BORROWED_QUESTIONS[topic]];
  const out: TopicQuestion[] = [];
  const seen = new Set<string>();
  for (const q of candidates) {
    const key = suggestionKey(topic, q);
    if (seen.has(key) || ((q.model || q.premium) && !options.isPremium) || !answerable(key, f)) continue;
    seen.add(key);
    out.push(q);
    if (out.length >= VISIBLE_QUESTIONS_MAX) break;
  }
  return out;
}

/** The i18n key of a topic's name: cards carry a title, chips are their own label. */
export function topicTitleKey(topic: ChatTopic): string {
  return (CARD_TOPICS as readonly string[]).includes(topic)
    ? `holoTopics.cards.${topic}.title`
    : `holoTopics.chips.${topic}`;
}

/** One titled block of the grouped chat history: the general chats, or one topic's. */
export interface TopicHistorySection<T> {
  key: 'general' | ChatTopic;
  conversations: T[];
}

/**
 * General conversations first, then each topic in the order the Holo screen
 * shows them. Empty topics are left out; each section keeps the order it was
 * given (newest first, from the server).
 */
export function groupConversationsByTopic<T extends { topic?: string | null }>(
  conversations: T[]
): TopicHistorySection<T>[] {
  const general = conversations.filter((c) => !isChatTopic(c.topic));
  const sections: TopicHistorySection<T>[] = general.length ? [{ key: 'general', conversations: general }] : [];
  for (const topic of [...CARD_TOPICS, ...CHIP_TOPICS]) {
    const own = conversations.filter((c) => c.topic === topic);
    if (own.length) sections.push({ key: topic, conversations: own });
  }
  return sections;
}

/**
 * Which Holo greets each topic chat — one picture per topic (12 Oct), the same
 * on the card badge, in the chat hero and in the history rows.
 */
const HOLO_IMAGE: Record<ChatTopic, number> = {
  fridge: require('@/assets/holo/holo_topic_fridge.png'),
  dieting: require('@/assets/holo/holo_topic_dieting.png'),
  meal_plan: require('@/assets/holo/holo_topic_meal_plan.png'),
  activity: require('@/assets/holo/holo_topic_activity.png'),
  shopping: require('@/assets/holo/holo_topic_shopping.png'),
  budget: require('@/assets/holo/holo_topic_budget.png'),
  family: require('@/assets/holo/holo_topic_family.png'),
};

/** The same Holo on a topic's card badge as in its chat. */
export function topicHoloImage(topic: ChatTopic): number {
  return HOLO_IMAGE[topic];
}

/** Ionicons names for the cards and chips. */
export const TOPIC_ICON: Record<ChatTopic, string> = {
  fridge: 'snow-outline',
  dieting: 'flame-outline',
  meal_plan: 'calendar-outline',
  activity: 'walk-outline',
  shopping: 'cart-outline',
  budget: 'wallet-outline',
  family: 'people-outline',
};

/** Rounded aggregates, for what the phone shows; never sent. */
export interface ActivityAggregate {
  steps_rounded?: number;
  active_kcal_rounded?: number;
}

export const STEPS_ROUND = 500;
export const ACTIVE_KCAL_ROUND = 50;

function roundTo(n: number, step: number): number {
  return Math.round(n / step) * step;
}

/**
 * Turns the on-device summary into the aggregate. Null fields stay out
 * ("unknown is not zero"); an all-null summary yields undefined.
 */
export function activityAggregate(
  summary: { steps: number | null; activeKcal: number | null } | null | undefined
): ActivityAggregate | undefined {
  if (!summary) return undefined;
  const out: ActivityAggregate = {};
  if (typeof summary.steps === 'number' && Number.isFinite(summary.steps) && summary.steps >= 0) {
    out.steps_rounded = roundTo(summary.steps, STEPS_ROUND);
  }
  if (typeof summary.activeKcal === 'number' && Number.isFinite(summary.activeKcal) && summary.activeKcal >= 0) {
    out.active_kcal_rounded = roundTo(summary.activeKcal, ACTIVE_KCAL_ROUND);
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

/** The product that needs the user first (chat v2 Fridge card and topic hero). */
export interface ExpiringFact {
  id: string;
  name: string;
  emoji?: string | null;
  quantity?: number | null;
  unit?: string | null;
  /** Whole days from today; 0 = today, 1 = tomorrow. */
  daysUntil: number;
}

/** What the screens already know; every field optional so a cold store still renders. */
export interface TopicFacts {
  kcalTarget?: number | null;
  kcalRemaining?: number | null;
  /** Kcal logged today; the card pill reads "850 of 1 800 kcal". */
  kcalConsumed?: number | null;
  /** Translated diet goal label, e.g. "Balanced". */
  dietGoalLabel?: string | null;
  inventoryCount?: number;
  expiringCount?: number;
  /** The soonest-expiring product, when any expires within the window. */
  expiringFirst?: ExpiringFact | null;
  plannedToday?: number;
  /** Tonight's planned dinner, when the plan has one. */
  tonightTitle?: string | null;
  shoppingCount?: number;
  /** The open list's lines have been loaded, so `shoppingCount` 0 means empty. */
  shoppingKnown?: boolean;
  /** Buy again found usuals; false = known none, null/undefined = not known. */
  hasUsuals?: boolean | null;
  /** Already formatted, e.g. "€60". */
  weeklyBudgetLabel?: string | null;
  /** On-device aggregate; only read for the Activity topic once shown. */
  activity?: ActivityAggregate | null;
  /** Raw on-device step count — shown on the chip only, never sent. */
  stepsToday?: number | null;
  familyCount?: number | null;
}

export interface Line {
  key: string;
  params?: Record<string, string | number>;
}

/** Header status line under the topic title, e.g. "Balanced · 2 100 kcal goal". */
export function statusLine(topic: ChatTopic, f: TopicFacts): Line | null {
  switch (topic) {
    case 'dieting':
      if (f.kcalTarget && f.dietGoalLabel) return { key: 'holoTopics.status.dieting', params: { goal: f.dietGoalLabel, kcal: f.kcalTarget } };
      if (f.kcalTarget) return { key: 'holoTopics.status.dieting_kcal', params: { kcal: f.kcalTarget } };
      if (f.dietGoalLabel) return { key: 'holoTopics.status.dieting_goal', params: { goal: f.dietGoalLabel } };
      return null;
    case 'fridge':
      return { key: 'holoTopics.status.fridge', params: { count: f.inventoryCount ?? 0, expiring: f.expiringCount ?? 0 } };
    case 'meal_plan':
      return { key: 'holoTopics.status.meal_plan', params: { count: f.plannedToday ?? 0 } };
    case 'activity':
      return { key: 'holoTopics.status.activity' };
    case 'shopping':
      return { key: 'holoTopics.status.shopping', params: { count: f.shoppingCount ?? 0 } };
    case 'budget':
      return f.weeklyBudgetLabel ? { key: 'holoTopics.status.budget', params: { amount: f.weeklyBudgetLabel } } : null;
    case 'family':
      return { key: 'holoTopics.status.family' };
  }
}

/**
 * Holo's opening line. Deterministic, from numbers the app already has. The
 * activity values appear only on the Activity topic and only once the phone
 * answered a question about today with them.
 */
export function contextLine(topic: ChatTopic, f: TopicFacts, opts: { activityShared?: boolean } = {}): Line {
  switch (topic) {
    case 'fridge':
      return { key: 'holoTopics.context.fridge', params: { count: f.inventoryCount ?? 0, expiring: f.expiringCount ?? 0 } };
    case 'dieting':
      if (typeof f.kcalRemaining === 'number') return { key: 'holoTopics.context.dieting', params: { remaining: Math.max(0, Math.round(f.kcalRemaining)) } };
      return { key: 'holoTopics.context.dieting_no_goal' };
    case 'meal_plan':
      return { key: 'holoTopics.context.meal_plan', params: { count: f.plannedToday ?? 0 } };
    case 'activity': {
      const a = opts.activityShared ? f.activity : null;
      if (a && typeof a.steps_rounded === 'number' && typeof a.active_kcal_rounded === 'number') {
        return { key: 'holoTopics.context.activity_shared', params: { steps: a.steps_rounded, kcal: a.active_kcal_rounded } };
      }
      if (a && typeof a.steps_rounded === 'number') return { key: 'holoTopics.context.activity_steps', params: { steps: a.steps_rounded } };
      return { key: 'holoTopics.context.activity' };
    }
    case 'shopping':
      return { key: 'holoTopics.context.shopping', params: { count: f.shoppingCount ?? 0 } };
    case 'budget':
      return f.weeklyBudgetLabel
        ? { key: 'holoTopics.context.budget', params: { amount: f.weeklyBudgetLabel } }
        : { key: 'holoTopics.context.budget_none' };
    case 'family':
      return { key: 'holoTopics.context.family' };
  }
}

/**
 * Chat v2 (mockups `docs/mockups/chat`): the two-line opening on a topic's
 * empty state — "I see 28 items." / "One needs you soon." Same rules as
 * `contextLine`: deterministic, and activity values only once shared.
 */
export function openingLines(
  topic: ChatTopic,
  f: TopicFacts,
  opts: { activityShared?: boolean } = {}
): { title: Line; subtitle: Line } {
  switch (topic) {
    case 'fridge': {
      const expiring = f.expiringCount ?? 0;
      return {
        title: { key: 'holoTopics.opening.fridge.title', params: { count: f.inventoryCount ?? 0 } },
        subtitle: expiring > 0
          ? { key: 'holoTopics.opening.fridge.soon', params: { count: expiring } }
          : { key: 'holoTopics.opening.fridge.calm' },
      };
    }
    case 'dieting':
      if (typeof f.kcalRemaining === 'number') {
        return {
          title: { key: 'holoTopics.opening.dieting.title', params: { remaining: Math.max(0, Math.round(f.kcalRemaining)) } },
          subtitle: f.kcalTarget
            ? { key: 'holoTopics.opening.dieting.goal', params: { kcal: f.kcalTarget } }
            : { key: 'holoTopics.opening.dieting.no_goal' },
        };
      }
      return { title: { key: 'holoTopics.opening.dieting.no_goal_title' }, subtitle: { key: 'holoTopics.opening.dieting.no_goal' } };
    case 'meal_plan':
      return {
        title: { key: 'holoTopics.opening.meal_plan.title', params: { count: f.plannedToday ?? 0 } },
        subtitle: f.tonightTitle
          ? { key: 'holoTopics.opening.meal_plan.tonight', params: { title: f.tonightTitle } }
          : { key: 'holoTopics.opening.meal_plan.empty' },
      };
    case 'activity':
      return { title: { key: 'holoTopics.opening.activity.title' }, subtitle: contextLine(topic, f, opts) };
    case 'shopping':
      return {
        title: { key: 'holoTopics.opening.shopping.title', params: { count: f.shoppingCount ?? 0 } },
        subtitle: { key: 'holoTopics.opening.shopping.subtitle' },
      };
    case 'budget':
      return {
        title: f.weeklyBudgetLabel
          ? { key: 'holoTopics.opening.budget.title', params: { amount: f.weeklyBudgetLabel } }
          : { key: 'holoTopics.opening.budget.none_title' },
        subtitle: { key: f.weeklyBudgetLabel ? 'holoTopics.opening.budget.subtitle' : 'holoTopics.opening.budget.none' },
      };
    case 'family':
      return { title: { key: 'holoTopics.opening.family.title' }, subtitle: { key: 'holoTopics.opening.family.subtitle' } };
  }
}

/** The small status pill on a topic card; `warn` draws it amber. Null = no pill. */
export interface CardPill extends Line {
  tone: 'ok' | 'warn';
}

export function cardPill(topic: CardTopic, f: TopicFacts): CardPill | null {
  switch (topic) {
    case 'fridge': {
      const first = f.expiringFirst;
      if (!first) return null;
      if (first.daysUntil <= 0) return { key: 'holoTopics.pill.expires_today', params: { count: f.expiringCount ?? 1 }, tone: 'warn' };
      if (first.daysUntil === 1) return { key: 'holoTopics.pill.expires_tomorrow', params: { count: f.expiringCount ?? 1 }, tone: 'warn' };
      return { key: 'holoTopics.pill.expiring_soon', params: { count: f.expiringCount ?? 1 }, tone: 'warn' };
    }
    case 'dieting':
      if (f.kcalTarget && typeof f.kcalConsumed === 'number') {
        return { key: 'holoTopics.pill.kcal', params: { eaten: Math.max(0, Math.round(f.kcalConsumed)), target: f.kcalTarget }, tone: 'ok' };
      }
      return null;
    case 'meal_plan':
      return f.tonightTitle ? { key: 'holoTopics.pill.tonight', params: { title: f.tonightTitle }, tone: 'ok' } : null;
    case 'shopping':
      // Same figure the chip carried, worded like the chat status line ("18 items on the list").
      return f.shoppingCount ? { key: 'holoTopics.status.shopping', params: { count: f.shoppingCount }, tone: 'ok' } : null;
  }
}

/** The figure beside a chip's label: today's steps, the budget, nothing for Family. */
export function chipDetail(topic: ChipTopic, f: TopicFacts): string | null {
  switch (topic) {
    case 'activity':
      // Display only: the raw count stays on the chip, the payload still rounds.
      return typeof f.stepsToday === 'number' && f.stepsToday >= 0 ? String(Math.round(f.stepsToday)) : null;
    case 'budget':
      return f.weeklyBudgetLabel ?? null;
    case 'family':
      return f.familyCount && f.familyCount > 1 ? String(f.familyCount) : null;
  }
}

/** The extra request fields for one send: the topic, and never any activity. */
export function topicPayload(topic: ChatTopic): { topic: ChatTopic } {
  return { topic };
}

/** Active kcal from which "should I eat more" says a slightly bigger meal fits. */
export const EAT_MORE_ACTIVE_KCAL = 300;

function sameLocalDay(a: number, b: number): boolean {
  const x = new Date(a);
  const y = new Date(b);
  return x.getFullYear() === y.getFullYear() && x.getMonth() === y.getMonth() && x.getDate() === y.getDate();
}

/**
 * Holo's reply to an `onDevice` question, from today's on-device activity
 * read. A read from another day counts as none, and so does a value that
 * rounds to zero. Null when the question is not answered on the phone.
 */
export function onDeviceAnswer(
  topic: ChatTopic,
  question: TopicQuestion | null,
  today: { steps: number | null; activeKcal: number | null; readAt: number } | null | undefined,
  now: number = Date.now()
): Line | null {
  if (topic !== 'activity' || !question?.onDevice) return null;
  const a = today && sameLocalDay(today.readAt, now) ? activityAggregate(today) : undefined;
  const steps = a?.steps_rounded ? a.steps_rounded : null;
  const kcal = a?.active_kcal_rounded ? a.active_kcal_rounded : null;
  switch (question.key) {
    case 'moved':
      if (steps != null && kcal != null) return { key: 'holoTopics.onDevice.moved_both', params: { steps, kcal } };
      if (steps != null) return { key: 'holoTopics.onDevice.moved_steps', params: { steps } };
      if (kcal != null) return { key: 'holoTopics.onDevice.moved_kcal', params: { kcal } };
      return { key: 'holoTopics.onDevice.moved_none' };
    case 'eat_more':
      if (kcal == null) return { key: 'holoTopics.onDevice.eat_more_none' };
      return { key: kcal >= EAT_MORE_ACTIVE_KCAL ? 'holoTopics.onDevice.eat_more_high' : 'holoTopics.onDevice.eat_more_low', params: { kcal } };
    default:
      return null;
  }
}
