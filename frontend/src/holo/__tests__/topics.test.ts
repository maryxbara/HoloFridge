/**
 * S19 topic tables and builders. The health rule is the point of most of
 * these: nothing about steps or active kcal leaves the device; the two
 * questions about today are answered on the phone.
 */
import {
  CARD_TOPICS,
  CHIP_TOPICS,
  TOPIC_QUESTIONS,
  activityAggregate,
  cardPill,
  chipDetail,
  contextLine,
  groupConversationsByTopic,
  isChatTopic,
  onDeviceAnswer,
  openingLines,
  questionLabelKey,
  statusLine,
  suggestionKey,
  topicPayload,
  topicTitleKey,
  visibleQuestions,
  type ChatTopic,
  type TopicFacts,
} from '../topics';
import en from '@/i18n/locales/en.json';

const facts = {
  kcalTarget: 2100,
  kcalRemaining: 640.4,
  dietGoalLabel: 'Balanced',
  inventoryCount: 12,
  expiringCount: 2,
  plannedToday: 3,
  shoppingCount: 5,
  weeklyBudgetLabel: '€60',
  activity: { steps_rounded: 6500, active_kcal_rounded: 350 },
};

describe('S19 topics', () => {
  it('four cards, three chips, four questions each', () => {
    expect([...CARD_TOPICS]).toEqual(['fridge', 'dieting', 'meal_plan', 'shopping']);
    expect([...CHIP_TOPICS]).toEqual(['activity', 'budget', 'family']);
    for (const topic of [...CARD_TOPICS, ...CHIP_TOPICS]) {
      expect(TOPIC_QUESTIONS[topic]).toHaveLength(4);
      expect(isChatTopic(topic)).toBe(true);
    }
    // Only the Activity topic has questions the phone answers, and they are Premium, not model.
    const onDevice = TOPIC_QUESTIONS.activity.filter((q) => q.onDevice);
    expect(onDevice.map((q) => q.key)).toEqual(['moved', 'eat_more']);
    for (const q of onDevice) {
      expect(q.premium).toBe(true);
      expect(q.model).toBeUndefined();
    }
    for (const topic of ['fridge', 'dieting', 'meal_plan', 'shopping', 'budget', 'family'] as const) {
      expect(TOPIC_QUESTIONS[topic].some((q) => q.onDevice)).toBe(false);
    }
  });

  it('rounds steps to 500 and active kcal to 50; unknown stays unknown', () => {
    expect(activityAggregate({ steps: 6374, activeKcal: 333 })).toEqual({ steps_rounded: 6500, active_kcal_rounded: 350 });
    expect(activityAggregate({ steps: 6374, activeKcal: null })).toEqual({ steps_rounded: 6500 });
    expect(activityAggregate({ steps: null, activeKcal: null })).toBeUndefined();
    expect(activityAggregate(null)).toBeUndefined();
  });

  it('status line: "Balanced · 2100 kcal goal" shape, graceful without a goal', () => {
    expect(statusLine('dieting', facts)).toEqual({ key: 'holoTopics.status.dieting', params: { goal: 'Balanced', kcal: 2100 } });
    expect(statusLine('dieting', { ...facts, dietGoalLabel: null })).toEqual({ key: 'holoTopics.status.dieting_kcal', params: { kcal: 2100 } });
    expect(statusLine('dieting', {})).toBeNull();
    expect(statusLine('fridge', facts)).toEqual({ key: 'holoTopics.status.fridge', params: { count: 12, expiring: 2 } });
    expect(statusLine('budget', { ...facts, weeklyBudgetLabel: null })).toBeNull();
  });

  it('context line never carries health values unless Activity topic and shared', () => {
    const json = (topic: Parameters<typeof contextLine>[0], shared?: boolean) => JSON.stringify(contextLine(topic, facts, { activityShared: shared }));
    for (const topic of ['fridge', 'dieting', 'meal_plan', 'shopping', 'budget', 'family'] as const) {
      expect(json(topic, true)).not.toContain('6500');
      expect(json(topic, true)).not.toContain('350');
    }
    expect(contextLine('activity', facts)).toEqual({ key: 'holoTopics.context.activity' });
    expect(contextLine('activity', facts, { activityShared: false })).toEqual({ key: 'holoTopics.context.activity' });
    expect(contextLine('activity', facts, { activityShared: true })).toEqual({
      key: 'holoTopics.context.activity_shared',
      params: { steps: 6500, kcal: 350 },
    });
    expect(contextLine('dieting', facts)).toEqual({ key: 'holoTopics.context.dieting', params: { remaining: 640 } });
    expect(contextLine('dieting', { ...facts, kcalRemaining: null })).toEqual({ key: 'holoTopics.context.dieting_no_goal' });
  });

  it('request payload is the topic only, never activity', () => {
    expect(topicPayload('activity')).toEqual({ topic: 'activity' });
    expect(topicPayload('dieting')).toEqual({ topic: 'dieting' });
  });
});

describe('onDeviceAnswer: the phone answers the two questions about today', () => {
  const NOW = new Date(2026, 9, 26, 18, 0).getTime();
  const today = (steps: number | null, activeKcal: number | null, readAt = NOW - 60_000) => ({ steps, activeKcal, readAt });
  const [moved, eatMore, walk] = TOPIC_QUESTIONS.activity;
  const label = (path: string) => path.split('.').reduce<any>((node, part) => node?.[part], en);

  it('"Did I move enough today?" reads rounded steps and active kcal', () => {
    expect(onDeviceAnswer('activity', moved, today(6374, 333), NOW)).toEqual({ key: 'holoTopics.onDevice.moved_both', params: { steps: 6500, kcal: 350 } });
    expect(onDeviceAnswer('activity', moved, today(6374, null), NOW)).toEqual({ key: 'holoTopics.onDevice.moved_steps', params: { steps: 6500 } });
    expect(onDeviceAnswer('activity', moved, today(null, 333), NOW)).toEqual({ key: 'holoTopics.onDevice.moved_kcal', params: { kcal: 350 } });
    expect(onDeviceAnswer('activity', moved, today(null, null), NOW)).toEqual({ key: 'holoTopics.onDevice.moved_none' });
    expect(onDeviceAnswer('activity', moved, today(120, 10), NOW)).toEqual({ key: 'holoTopics.onDevice.moved_none' });
    expect(onDeviceAnswer('activity', moved, null, NOW)).toEqual({ key: 'holoTopics.onDevice.moved_none' });
  });

  it('"Should I eat more?" follows active kcal, never a model', () => {
    expect(onDeviceAnswer('activity', eatMore, today(9000, 520), NOW)).toEqual({ key: 'holoTopics.onDevice.eat_more_high', params: { kcal: 500 } });
    expect(onDeviceAnswer('activity', eatMore, today(9000, 290), NOW)).toEqual({ key: 'holoTopics.onDevice.eat_more_high', params: { kcal: 300 } });
    expect(onDeviceAnswer('activity', eatMore, today(9000, 180), NOW)).toEqual({ key: 'holoTopics.onDevice.eat_more_low', params: { kcal: 200 } });
    expect(onDeviceAnswer('activity', eatMore, today(9000, null), NOW)).toEqual({ key: 'holoTopics.onDevice.eat_more_none' });
  });

  it('a read from yesterday counts as none', () => {
    const yesterday = new Date(2026, 9, 25, 23, 30).getTime();
    expect(onDeviceAnswer('activity', moved, today(6374, 333, yesterday), NOW)).toEqual({ key: 'holoTopics.onDevice.moved_none' });
    expect(onDeviceAnswer('activity', eatMore, today(6374, 333, yesterday), NOW)).toEqual({ key: 'holoTopics.onDevice.eat_more_none' });
  });

  it('answers nothing else: other questions, other topics, typed text', () => {
    expect(onDeviceAnswer('activity', walk, today(6374, 333), NOW)).toBeNull();
    expect(onDeviceAnswer('activity', null, today(6374, 333), NOW)).toBeNull();
    expect(onDeviceAnswer('dieting', moved, today(6374, 333), NOW)).toBeNull();
  });

  it('every reply has calm English copy with its placeholders', () => {
    for (const k of ['moved_both', 'moved_steps', 'moved_kcal', 'moved_none', 'eat_more_high', 'eat_more_low', 'eat_more_none']) {
      const text = label(`holoTopics.onDevice.${k}`);
      expect(typeof text).toBe('string');
      expect(text).not.toContain('!');
      expect(text).not.toMatch(/diagnos|treat|cure|deficien/i);
    }
    expect(label('holoTopics.onDevice.moved_both')).toMatch(/\{\{steps\}\}[\s\S]*\{\{kcal\}\}/);
  });
});

describe('chat history by topic', () => {
  it('puts general chats first, then topics in screen order, newest first inside each', () => {
    const sections = groupConversationsByTopic([
      { id: 's1', topic: 'shopping' },
      { id: 'g1', topic: null },
      { id: 'f1', topic: 'fridge' },
      { id: 'g2' },
      { id: 'f2', topic: 'fridge' },
      { id: 'x1', topic: 'crypto' },
    ]);
    expect(sections.map((s) => [s.key, s.conversations.map((c) => c.id)])).toEqual([
      // An unknown topic is not a section of its own.
      ['general', ['g1', 'g2', 'x1']],
      ['fridge', ['f1', 'f2']],
      ['shopping', ['s1']],
    ]);
  });

  it('leaves the general section out when every chat has a topic', () => {
    expect(groupConversationsByTopic([{ id: 'd1', topic: 'dieting' }]).map((s) => s.key)).toEqual(['dieting']);
  });

  it('names cards by their title and chips by their label', () => {
    expect(topicTitleKey('meal_plan')).toBe('holoTopics.cards.meal_plan.title');
    expect(topicTitleKey('budget')).toBe('holoTopics.chips.budget');
  });
});

describe('chat v2: opening lines, card pills, chip details', () => {
  const soon = { id: 'm', name: 'Milk', daysUntil: 1 };

  it('opens the fridge with the count and how many need attention, calm when none do', () => {
    expect(openingLines('fridge', facts)).toEqual({
      title: { key: 'holoTopics.opening.fridge.title', params: { count: 12 } },
      subtitle: { key: 'holoTopics.opening.fridge.soon', params: { count: 2 } },
    });
    expect(openingLines('fridge', { ...facts, expiringCount: 0 }).subtitle).toEqual({ key: 'holoTopics.opening.fridge.calm' });
  });

  it('opens dieting with rounded kcal left and the goal, or admits there is no goal', () => {
    expect(openingLines('dieting', facts)).toEqual({
      title: { key: 'holoTopics.opening.dieting.title', params: { remaining: 640 } },
      subtitle: { key: 'holoTopics.opening.dieting.goal', params: { kcal: 2100 } },
    });
    expect(openingLines('dieting', { ...facts, kcalRemaining: -30 }).title.params).toEqual({ remaining: 0 });
    expect(openingLines('dieting', {}).title.key).toBe('holoTopics.opening.dieting.no_goal_title');
  });

  it('meal plan names tonight, budget and shopping read their figures', () => {
    expect(openingLines('meal_plan', { ...facts, tonightTitle: 'Lentil soup' }).subtitle).toEqual({
      key: 'holoTopics.opening.meal_plan.tonight',
      params: { title: 'Lentil soup' },
    });
    expect(openingLines('meal_plan', facts).subtitle.key).toBe('holoTopics.opening.meal_plan.empty');
    expect(openingLines('budget', facts).title).toEqual({ key: 'holoTopics.opening.budget.title', params: { amount: '€60' } });
    expect(openingLines('budget', {}).title.key).toBe('holoTopics.opening.budget.none_title');
    expect(openingLines('shopping', facts).title.params).toEqual({ count: 5 });
  });

  it('activity opening never carries steps until shared, and then only the aggregate', () => {
    const closed = openingLines('activity', { ...facts, stepsToday: 6374 });
    expect(JSON.stringify(closed)).not.toContain('6374');
    expect(closed.subtitle.key).toBe('holoTopics.context.activity');
    const shared = openingLines('activity', { ...facts, stepsToday: 6374 }, { activityShared: true });
    expect(shared.subtitle).toEqual({ key: 'holoTopics.context.activity_shared', params: { steps: 6500, kcal: 350 } });
    expect(JSON.stringify(shared)).not.toContain('6374');
  });

  it('fridge pill is amber and reads today / tomorrow / soon off the first item', () => {
    expect(cardPill('fridge', facts)).toBeNull();
    expect(cardPill('fridge', { ...facts, expiringFirst: { ...soon, daysUntil: 0 } })).toEqual({
      key: 'holoTopics.pill.expires_today',
      params: { count: 2 },
      tone: 'warn',
    });
    expect(cardPill('fridge', { ...facts, expiringFirst: soon })?.key).toBe('holoTopics.pill.expires_tomorrow');
    expect(cardPill('fridge', { ...facts, expiringFirst: { ...soon, daysUntil: 3 } })?.key).toBe('holoTopics.pill.expiring_soon');
  });

  it('dieting, meal plan and shopping pills need their figure, else no pill', () => {
    expect(cardPill('dieting', facts)).toBeNull();
    expect(cardPill('dieting', { ...facts, kcalConsumed: 849.6 })).toEqual({
      key: 'holoTopics.pill.kcal',
      params: { eaten: 850, target: 2100 },
      tone: 'ok',
    });
    expect(cardPill('meal_plan', facts)).toBeNull();
    expect(cardPill('meal_plan', { ...facts, tonightTitle: 'Soup' })?.params).toEqual({ title: 'Soup' });
    expect(cardPill('shopping', facts)).toEqual({ key: 'holoTopics.status.shopping', params: { count: 5 }, tone: 'ok' });
    expect(cardPill('shopping', { ...facts, shoppingCount: 0 })).toBeNull();
  });

  it('chip details: steps, budget label, family only when more than one', () => {
    expect(chipDetail('activity', facts)).toBeNull();
    // Display only: the raw count stays on the chip, the payload still rounds.
    expect(chipDetail('activity', { ...facts, stepsToday: 6374 })).toBe('6374');
    expect(chipDetail('budget', facts)).toBe('€60');
    expect(chipDetail('budget', {})).toBeNull();
    expect(chipDetail('family', { familyCount: 1 })).toBeNull();
    expect(chipDetail('family', { familyCount: 4 })).toBe('4');
  });
});

describe('suggested questions follow the data', () => {
  const ALL: ChatTopic[] = ['fridge', 'dieting', 'meal_plan', 'shopping', 'activity', 'budget', 'family'];
  /** backend holoSuggestionAnswers.ts SUGGESTION_KEYS: what the server answers by key. */
  const SERVER_KEYS = new Set([
    'fridge.use_first', 'fridge.cook_tonight', 'fridge.storage', 'fridge.low_on',
    'dieting.left', 'dieting.fits', 'dieting.lighter', 'dieting.protein', 'dieting.snack',
    'meal_plan.week', 'meal_plan.swap', 'meal_plan.shop', 'meal_plan.prep',
    'activity.moved', 'activity.eat_more', 'activity.walk', 'activity.rest_day',
    'shopping.missing', 'shopping.usual', 'shopping.tonight', 'shopping.sections', 'shopping.plan_week',
    'budget.cheapest', 'budget.swaps', 'budget.under', 'budget.waste',
    'family.kids', 'family.portions', 'family.batch', 'family.everyone',
  ]);
  const keys = (topic: ChatTopic, f: TopicFacts, isPremium = true) => visibleQuestions(topic, f, { isPremium }).map((q) => suggestionKey(topic, q));
  const label = (path: string) => path.split('.').reduce<any>((node, part) => node?.[part], en);

  it('every question shown has a server key and an English label; never more than four', () => {
    for (const topic of ALL) {
      for (const f of [facts, {}, { ...facts, inventoryCount: 0, shoppingKnown: true, shoppingCount: 0, hasUsuals: false, kcalTarget: null }] as TopicFacts[]) {
        for (const isPremium of [true, false]) {
          const shown = visibleQuestions(topic, f, { isPremium });
          expect(shown.length).toBeLessThanOrEqual(4);
          for (const q of shown) {
            expect(SERVER_KEYS.has(suggestionKey(topic, q))).toBe(true);
            expect(typeof label(questionLabelKey(topic, q))).toBe('string');
          }
        }
      }
    }
    expect(typeof label('holoTopics.questions.shopping.plan_week')).toBe('string');
  });

  it('Shopping with 3 open lines offers grouping; a known-empty list does not', () => {
    expect(keys('shopping', { ...facts, shoppingKnown: true, shoppingCount: 3 })).toContain('shopping.sections');
    expect(keys('shopping', { ...facts, shoppingKnown: true, shoppingCount: 0 })).not.toContain('shopping.sections');
    // A list not loaded yet is not an empty list.
    expect(keys('shopping', { ...facts, shoppingKnown: false, shoppingCount: 0 })).toContain('shopping.sections');
  });

  it('"What do I usually buy?" only once there is history to answer from', () => {
    expect(keys('shopping', { ...facts, hasUsuals: false })).not.toContain('shopping.usual');
    expect(keys('shopping', { ...facts, hasUsuals: true })).toContain('shopping.usual');
    expect(keys('shopping', { ...facts, hasUsuals: null })).toContain('shopping.usual');
  });

  it('a topic borrows another topic’s data question when its own does not apply', () => {
    const emptyFridge = { ...facts, inventoryCount: 0, shoppingKnown: true, shoppingCount: 3 };
    expect(keys('fridge', emptyFridge)).toEqual(['shopping.sections', 'shopping.missing']);
    expect(keys('shopping', { ...facts, shoppingKnown: true, shoppingCount: 0, hasUsuals: false })).toEqual([
      'shopping.missing',
      'shopping.tonight',
      'fridge.low_on',
      'fridge.cook_tonight',
    ]);
  });

  it('Dieting leads with calories left when there is a goal; free plans see only data questions', () => {
    expect(keys('dieting', facts)[0]).toBe('dieting.left');
    expect(keys('dieting', { ...facts, kcalTarget: null })).not.toContain('dieting.left');
    expect(keys('dieting', facts, false)).toEqual(['dieting.left', 'meal_plan.week']);
    expect(keys('activity', facts, false)).toEqual([]);
  });
});
