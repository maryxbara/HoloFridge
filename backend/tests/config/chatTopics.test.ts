import {
  CHAT_TOPICS,
  buildTopicContext,
  intentAllowedForTopic,
  isChatTopic,
  topicOutOfScopeLine,
} from '../../src/config/multilingualPersonality';

describe('S19 topic chats — config', () => {
  it('knows the four cards and three chips', () => {
    expect([...CHAT_TOPICS]).toEqual(['fridge', 'dieting', 'meal_plan', 'activity', 'shopping', 'budget', 'family']);
    expect(isChatTopic('fridge')).toBe(true);
    expect(isChatTopic('weather')).toBe(false);
    expect(isChatTopic(undefined)).toBe(false);
  });

  it('activity is text only; other topics keep their own actions and nothing else', () => {
    expect(intentAllowedForTopic('activity', 'HELP')).toBe(true);
    expect(intentAllowedForTopic('activity', 'INVENTORY_ADD')).toBe(false);
    expect(intentAllowedForTopic('activity', 'RECIPE_SUGGEST_FROM_INVENTORY')).toBe(false);
    expect(intentAllowedForTopic('dieting', 'SHOPPING_LIST_ADD')).toBe(false);
    expect(intentAllowedForTopic('dieting', 'INVENTORY_REMOVE')).toBe(false);
    expect(intentAllowedForTopic('fridge', 'INVENTORY_REMOVE')).toBe(true);
    expect(intentAllowedForTopic('fridge', 'SHOPPING_LIST_ADD')).toBe(false);
    expect(intentAllowedForTopic('shopping', 'SHOPPING_LIST_ADD')).toBe(true);
    expect(intentAllowedForTopic('meal_plan', 'RECIPE_ADD_MISSING_TO_SHOPPING_LIST')).toBe(true);
    // Read-only questions the pre-router answers are on topic for every food topic.
    expect(intentAllowedForTopic('fridge', 'show_expiring')).toBe(true);
    expect(intentAllowedForTopic('meal_plan', 'SHOPPING_LIST_SUMMARY')).toBe(true);
    expect(intentAllowedForTopic('budget', 'show_expiring')).toBe(true);
    expect(intentAllowedForTopic('activity', 'show_inventory')).toBe(false);
    // No topic: today's behaviour, everything allowed.
    expect(intentAllowedForTopic(undefined, 'INVENTORY_ADD')).toBe(true);
  });

  it('never puts activity into a topic context', () => {
    expect(buildTopicContext).toHaveLength(1);
    for (const topic of CHAT_TOPICS) {
      const ctx = (buildTopicContext as (...args: unknown[]) => string)(topic, { steps_rounded: 6500, active_kcal_rounded: 350 });
      expect(ctx).toBe(buildTopicContext(topic));
      expect(ctx).not.toMatch(/6500|350|Today so far|kcal active|shared by the user/);
    }
    expect(buildTopicContext('dieting')).toMatch(/Never state calorie or macro numbers/);
  });

  it('out-of-scope line is one sentence, no exclamation marks, EN and UA, fallback EN', () => {
    for (const lang of ['en', 'ua', 'uk-UA', 'de']) {
      const line = topicOutOfScopeLine(lang);
      expect(line).not.toContain('!');
      expect(line.split(/[.?]/).filter(Boolean)).toHaveLength(1);
    }
    expect(topicOutOfScopeLine('de')).toBe(topicOutOfScopeLine('en'));
    expect(topicOutOfScopeLine('ua')).not.toBe(topicOutOfScopeLine('en'));
  });
});
