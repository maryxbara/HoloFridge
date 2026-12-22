/**
 * Quick actions under a Holo answer, and the shared answer line layout.
 *
 * Every chat (main, topic, recipe, shopping) derives its chips from the same
 * function, so these tests pin what a user is offered for each kind of answer:
 * a server action is honoured, a card gets the obvious next step, the newest
 * answer always points somewhere in the app, and nothing is offered twice.
 */

// The module also exports the runner hook, which pulls in the stores; only the
// pure derivation is under test here.
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);
jest.mock('@/hooks/useTheme', () => ({ useTheme: () => ({ colors: { scheme: 'dark', deepTurquoise: '#32C0B5' } }) }));
jest.mock('@/store/useShoppingListStore', () => ({ useShoppingListStore: jest.fn() }));
jest.mock('@/store/useAuthStore', () => ({ useAuthStore: jest.fn() }));
jest.mock('@/store/useSubscriptionStore', () => ({ useSubscriptionStore: jest.fn() }));
jest.mock('@/store/useHoloToastStore', () => ({ holoToast: {} }));

import { deriveQuickActions, type HoloQuickAction } from '../HoloQuickActions';
import { parseAnswerLines } from '../AnswerText';

const t = (key: string) => key;

const kinds = (actions: HoloQuickAction[]) => actions.map((a) => a.id);

describe('deriveQuickActions', () => {
  it('offers nothing for user turns and answers still streaming', () => {
    expect(deriveQuickActions({ message: { role: 'user', content: 'hi' }, scope: 'main', isLast: true, t })).toEqual([]);
    expect(
      deriveQuickActions({ message: { role: 'assistant', content: '', pending: true }, scope: 'main', isLast: true, t })
    ).toEqual([]);
  });

  it('turns server actions into chips: open_screen navigates, follow-ups send their label', () => {
    const actions = deriveQuickActions({
      message: {
        role: 'assistant',
        content: 'Here you go.',
        metadata: {
          type: 'general',
          data: {
            actions: [
              { type: 'open_screen', label: 'See the list', params: { screen: 'shopping_list' } },
              { type: 'another_recipe', label: 'Another one' },
              { type: 'open_screen', label: 'Nowhere', params: { screen: 'settings_about' } },
            ],
          },
        },
      },
      scope: 'main',
      isLast: false,
      t,
    });

    expect(actions).toEqual([
      { id: 'nav:shopping', label: 'See the list', run: { kind: 'navigate', target: 'shopping' } },
      { id: 'send:another_recipe', label: 'Another one', run: { kind: 'send', text: 'Another one' } },
    ]);
  });

  it('adds missing ingredients to the shopping list from the answer grounding', () => {
    const actions = deriveQuickActions({
      message: {
        role: 'assistant',
        content: 'You are short of two things.',
        metadata: {
          type: 'general',
          data: { grounding: { missing_items: ['Feta', 'Olives'] } },
        },
      },
      scope: 'main',
      isLast: false,
      t,
    });

    expect(actions[0]).toEqual({
      id: 'shopping:add',
      label: 'holo.quickActions.addToList',
      run: { kind: 'add_to_shopping', items: ['Feta', 'Olives'] },
    });
  });

  it('does not duplicate the recipe card buttons, but offers the next step', () => {
    const actions = deriveQuickActions({
      message: {
        role: 'assistant',
        content: 'Try this.',
        metadata: {
          type: 'recipe_suggestions',
          data: {
            recipe: { type: 'recipe', title: 'Shakshuka', recipe_id: 'r1', ingredients_need_to_buy: ['Feta'] },
            actions: [{ type: 'add_to_shopping_list', label: 'Add to list' }],
          },
        },
      },
      scope: 'main',
      isLast: false,
      t,
    });

    expect(kinds(actions)).toEqual(['send:another_recipe', 'nav:recipes']);
  });

  it('points the newest answer around the app, skipping the screen it sits on', () => {
    const main = deriveQuickActions({ message: { role: 'assistant', content: 'Hello.' }, scope: 'main', isLast: true, t });
    expect(kinds(main)).toEqual(['nav:recipes', 'nav:shopping', 'nav:home']);

    const shopping = deriveQuickActions({ message: { role: 'assistant', content: 'Hello.' }, scope: 'shopping', isLast: true, t });
    expect(kinds(shopping)).toEqual(['nav:recipes', 'nav:home']);

    const older = deriveQuickActions({ message: { role: 'assistant', content: 'Hello.' }, scope: 'main', isLast: false, t });
    expect(older).toEqual([]);
  });

  it('puts the surface extras first, never repeats an id, and caps at four', () => {
    const extra: HoloQuickAction[] = [
      { id: 'shopping:add', label: 'Add missing to list', run: { kind: 'add_to_shopping', items: ['Eggs'] } },
    ];
    const actions = deriveQuickActions({
      message: {
        role: 'assistant',
        content: 'Sure.',
        metadata: { type: 'general', data: { grounding: { missing_items: ['Eggs'] } } },
      },
      scope: 'recipe',
      isLast: true,
      t,
      extra,
    });

    expect(kinds(actions)).toEqual(['shopping:add', 'nav:recipes', 'nav:shopping', 'nav:home']);
    expect(actions[0].label).toBe('Add missing to list');
  });

  it('offers the meal plan and shopping list after a week plan', () => {
    const actions = deriveQuickActions({
      message: { role: 'assistant', content: 'Your week.', metadata: { type: 'week_plan', data: { weekPlan: {} } } },
      scope: 'main',
      isLast: false,
      t,
    });
    expect(kinds(actions)).toEqual(['nav:meal_plan', 'nav:shopping']);
  });
});

describe('parseAnswerLines', () => {
  it('splits paragraphs, bullets and numbered steps the same way for every chat', () => {
    const lines = parseAnswerLines(
      ['Here is the plan.', '', '- Eggs', '• Milk', '1. Whisk the eggs.', '2) Pour the milk.', 'Enjoy.'].join('\n')
    );
    expect(lines).toEqual([
      { kind: 'text', text: 'Here is the plan.' },
      { kind: 'bullet', text: 'Eggs' },
      { kind: 'bullet', text: 'Milk' },
      { kind: 'step', number: 1, text: 'Whisk the eggs.' },
      { kind: 'step', number: 2, text: 'Pour the milk.' },
      { kind: 'text', text: 'Enjoy.' },
    ]);
  });

  it('leaves a number that is part of the sentence alone', () => {
    expect(parseAnswerLines('2 eggs are enough.')).toEqual([{ kind: 'text', text: '2 eggs are enough.' }]);
    expect(parseAnswerLines('')).toEqual([]);
  });
});
