/**
 * The router call skipped for the plainest requests: whole-message matches
 * only, in a fresh chat only, with the same result the model router gives.
 */

import { shortcutRoute } from '../../src/services/holoRouterShortcut';

describe('plain recipe requests skip the router', () => {
  it.each([
    'What can I cook?',
    'what should i make tonight',
    'Suggest a recipe',
    'Give me some recipe ideas please',
    'Holo, what can I cook?',
    'Що приготувати?',
    'Що мені можна приготувати сьогодні',
    'Запропонуй мені рецепт',
    'Что приготовить?',
    'Посоветуй рецепт',
    'Ką pagaminti?',
    'Pasiūlyk man receptą',
    'Co ugotować dzisiaj?',
    'Zaproponuj przepis',
    'Was kann ich heute kochen?',
  ])('%s', (message) => {
    expect(shortcutRoute(message, false)).toEqual({
      intent_label: 'RECIPE_FROM_INVENTORY',
      mode: 'recipe_suggest',
      confidence: 0.9,
      constraints: { only_inventory: false },
      entities: { focus_items: [], focus_items_en: [] },
      follow_up: false,
    });
  });
});

describe('a meal type is carried into the constraints', () => {
  it.each([
    ['What can I cook for dinner?', 'dinner'],
    ["What's for supper tonight?", 'dinner'],
    ['Breakfast ideas', 'breakfast'],
    ['Що приготувати на вечерю?', 'dinner'],
    ['Запропонуй рецепт на сніданок', 'breakfast'],
    ['Что приготовить на обед?', 'lunch'],
    ['Ką pagaminti vakarienei?', 'dinner'],
    ['Co ugotować na obiad?', 'lunch'],
    ['Was kann ich zum Abendessen kochen?', 'dinner'],
  ])('%s → %s', (message, mealType) => {
    const result = shortcutRoute(message, false);
    expect(result?.intent_label).toBe('RECIPE_BY_MEAL_TYPE');
    expect(result?.constraints.meal_type).toBe(mealType);
  });
});

it('reads "cook with what is expiring" as the expiring-items intent', () => {
  expect(shortcutRoute("What can I cook with what's expiring soon?", false)?.intent_label).toBe(
    'RECIPE_USE_EXPIRING_SOON'
  );
});

describe('everything else goes to the model router', () => {
  it.each([
    'What can I cook with chicken?',
    'Suggest a vegan recipe',
    'What can I cook only from what I have?',
    'What can I cook in 15 minutes?',
    'Що приготувати з курки?',
    'Как хранить сыр?',
    'Add milk to my shopping list',
    'How do I store spinach?',
    'make it vegan',
    'dinner',
  ])('%s', (message) => {
    expect(shortcutRoute(message, false)).toBeNull();
  });

  it('never shortcuts inside a conversation, where the same words can be a reply', () => {
    expect(shortcutRoute('What can I cook?', true)).toBeNull();
  });
});
