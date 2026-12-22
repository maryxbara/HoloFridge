import {
  CHAT_TOPICS,
  buildTopicContext,
  stripCardsForTopic,
  topicAllowsCards,
  topicDepthRules,
} from '../../src/config/multilingualPersonality';
import { parseScopedAnswer } from '../../src/services/holoScopedAnswer';
import { HoloChatResponseSchema } from '../../src/types/holoChatSchemas';

describe('topic chats — depth and out-of-topic (9 Oct)', () => {
  it('every topic context carries the depth and out-of-topic rules', () => {
    for (const topic of CHAT_TOPICS) {
      const ctx = buildTopicContext(topic);
      expect(ctx).toContain('DEPTH:');
      expect(ctx).toContain('OUT OF TOPIC:');
      expect(ctx).toContain('900 characters');
      expect(ctx).toContain(topicDepthRules(topic));
    }
  });

  it('names the topic in the out-of-topic sentence instruction', () => {
    expect(topicDepthRules('activity')).toContain('stays on activity');
    expect(topicDepthRules('meal_plan')).toContain('stays on the meal plan');
    expect(topicDepthRules('fridge')).not.toContain('!');
  });

  it('activity is in scope for training questions and text only', () => {
    const ctx = buildTopicContext('activity');
    expect(ctx).toMatch(/training plans/);
    expect(ctx).toContain('"cards" MUST be []');
  });

  it('strips recipe cards and actions from Activity answers only', () => {
    const recipeAnswer = {
      mode: 'recipe_suggest',
      message_short: 'Here is a plan.',
      cards: [{ type: 'recipe', title: 'Oats' }],
      actions: [{ type: 'open_recipe' }],
    };
    expect(topicAllowsCards('activity')).toBe(false);
    expect(topicAllowsCards('fridge')).toBe(true);
    expect(topicAllowsCards(undefined)).toBe(true);

    const stripped = stripCardsForTopic('activity', recipeAnswer);
    expect(stripped).toEqual({ ...recipeAnswer, mode: 'inventory_help', cards: [], actions: [] });
    expect(stripCardsForTopic('fridge', recipeAnswer)).toBe(recipeAnswer);
    expect(stripCardsForTopic(undefined, recipeAnswer)).toBe(recipeAnswer);

    const text = { mode: 'inventory_help', message_short: 'Walk 20 minutes.', cards: [], actions: [] };
    expect(stripCardsForTopic('activity', text)).toBe(text);
  });

  it('the response schema accepts a full topic answer (up to 900 chars)', () => {
    const long = ('Start with a 10 minute walk, then add one strength day. ').repeat(16).trim();
    expect(long.length).toBeGreaterThan(280);
    expect(long.length).toBeLessThanOrEqual(900);
    const parsed = HoloChatResponseSchema.safeParse({
      mode: 'inventory_help',
      message_short: long,
      grounding: { used_from_inventory: [], expiring_soon_used: [], missing_items: [] },
      cards: [],
      actions: [],
    });
    expect(parsed.success).toBe(true);
  });
});

describe('recipe chat — swap options (9 Oct)', () => {
  it('reads a swap block and flattens it into the transcript text', () => {
    const { answer, text } = parseScopedAnswer({
      title: 'Instead of mint',
      intro: 'Any of these keep the dish fresh.',
      swap: {
        ingredient: 'Mint',
        options: [
          { name: 'Basil', amount: '6 leaves', note: 'sweeter, still fresh' },
          { name: 'Parsley', amount: '2 tbsp', note: 'milder' },
          { name: 'Cilantro', amount: '2 tbsp', note: 'more citrusy' },
          { name: 'Dill', amount: '1 tbsp' },
        ],
      },
    });
    expect(answer?.swap?.ingredient).toBe('Mint');
    expect(answer?.swap?.options).toHaveLength(3);
    expect(answer?.swap?.options[0]).toEqual({ name: 'Basil', amount: '6 leaves', note: 'sweeter, still fresh' });
    expect(text).toContain('- Basil, 6 leaves (sweeter, still fresh)');
    expect(text).not.toContain('Dill');
  });

  it('drops a swap without an ingredient or without usable options', () => {
    expect(parseScopedAnswer({ title: 'x', swap: { ingredient: '', options: [{ name: 'Basil' }] } }).answer?.swap).toBeUndefined();
    expect(parseScopedAnswer({ title: 'x', swap: { ingredient: 'Mint', options: [{ amount: '1' }] } }).answer?.swap).toBeUndefined();
    expect(parseScopedAnswer({ title: 'x', swap: 'Basil' }).answer).toEqual({ title: 'x', intro: '', bullets: [], steps: [], note: '' });
  });
});
