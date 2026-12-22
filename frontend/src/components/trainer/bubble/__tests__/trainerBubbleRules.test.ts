/**
 * Where a LEGRAM message bubbles up, which one wins, and what it says.
 */
import type { TFunction } from 'i18next';
import type { ThreadMessage, ThreadState } from '@/services/trainerApi';
import { belongsOn, bubbleLine, pagesFor, pickBubble, productInFridge } from '../trainerBubbleRules';

let seq = 0;
const msg = (over: Partial<ThreadMessage> = {}): ThreadMessage => {
  seq += 1;
  return {
    id: `m${seq}`,
    btMessageId: `bt${seq}`,
    sender: 'trainer',
    kind: 'card',
    cardType: 'recipe',
    body: {},
    replyToBtId: null,
    clientAction: null,
    delivery: 'sent',
    createdAt: `2026-11-10T10:${String(seq).padStart(2, '0')}:00Z`,
    readAt: null,
    ...over,
  };
};

const linked = (messages: ThreadMessage[]): ThreadState => ({
  link: { trainerCode: 'ANNA', trainerName: 'Anna', scopesGranted: [], linkedAt: '2026-11-01T10:00:00Z' } as ThreadState['link'],
  threadId: 't1',
  btThreadId: 'b1',
  unreadCount: messages.length,
  messages,
});

describe('routing per card type', () => {
  it('sends a recipe to the Recipes tab and to that recipe page only', () => {
    const m = msg({ cardType: 'recipe', body: { title: 'Red lentil soup', holo_recipe_id: 'r-42' } });
    expect(pagesFor(m, [])).toEqual([{ place: 'recipes' }, { place: 'recipe', recipeId: 'r-42' }]);
    expect(belongsOn(m, { place: 'recipe', recipeId: 'r-42' }, [])).toBe(true);
    expect(belongsOn(m, { place: 'recipe', recipeId: 'r-7' }, [])).toBe(false);
    expect(belongsOn(m, { place: 'home' }, [])).toBe(false);
  });

  it('sends a meal plan to Meal plan and shopping items to the Shopping list', () => {
    expect(pagesFor(msg({ cardType: 'meal_plan' }), [])).toEqual([{ place: 'mealPlan' }]);
    expect(pagesFor(msg({ cardType: 'shopping_items' }), [])).toEqual([{ place: 'shopping' }]);
  });

  it('sends product advice to the product card when it is in the fridge, otherwise to the Fridge', () => {
    const m = msg({ cardType: 'product_advice', body: { title: 'Greek yogurt' } });
    expect(pagesFor(m, ['Milk', 'greek yogurt 2%'])).toEqual([{ place: 'fridgeItem', itemName: 'greek yogurt 2%' }]);
    expect(belongsOn(m, { place: 'fridgeItem', itemName: 'Greek Yogurt 2%' }, ['greek yogurt 2%'])).toBe(true);
    expect(pagesFor(m, ['Milk'])).toEqual([{ place: 'fridge' }]);
  });

  it('sends a workout note and a plain message to Home', () => {
    expect(pagesFor(msg({ cardType: 'workout_note' }), [])).toEqual([{ place: 'home' }]);
    expect(pagesFor(msg({ kind: 'text', cardType: null, body: { text: 'Hi' } }), [])).toEqual([{ place: 'home' }]);
  });

  it('matches fridge names either way round, ignoring case', () => {
    expect(productInFridge('Spinach', ['baby spinach'])).toBe('baby spinach');
    expect(productInFridge('', ['baby spinach'])).toBeNull();
  });
});

describe('pickBubble', () => {
  const home = { place: 'home' as const };

  it('shows the newest unhandled message for the page', () => {
    const older = msg({ cardType: 'workout_note' });
    const newer = msg({ cardType: 'workout_note' });
    expect(pickBubble(linked([older, newer]), [], home, [])?.btMessageId).toBe(newer.btMessageId);
  });

  it('shows each message once: a handled one never comes back', () => {
    const a = msg({ cardType: 'workout_note' });
    const b = msg({ cardType: 'workout_note' });
    expect(pickBubble(linked([a, b]), [b.btMessageId], home, [])?.btMessageId).toBe(a.btMessageId);
    expect(pickBubble(linked([a, b]), [a.btMessageId, b.btMessageId], home, [])).toBeNull();
  });

  it('skips messages already opened or acted on', () => {
    const read = msg({ cardType: 'workout_note', readAt: '2026-11-10T11:00:00Z' });
    const acted = msg({ cardType: 'workout_note', clientAction: 'dismissed' });
    expect(pickBubble(linked([read, acted]), [], home, [])).toBeNull();
  });

  it('never bubbles the client’s own messages', () => {
    expect(pickBubble(linked([msg({ sender: 'client', kind: 'text', cardType: null })]), [], home, [])).toBeNull();
  });

  it('shows nothing after unlink', () => {
    const state = { ...linked([msg({ cardType: 'workout_note' })]), link: null };
    expect(pickBubble(state, [], home, [])).toBeNull();
    expect(pickBubble(null, [], home, [])).toBeNull();
  });
});

describe('bubbleLine', () => {
  const t = ((key: string, opts?: Record<string, unknown>) => `${key} ${JSON.stringify(opts ?? {})}`) as unknown as TFunction;

  it('opens with the trainer’s name and uses the line for the card type', () => {
    expect(bubbleLine(t, msg({ cardType: 'recipe', body: { title: 'Red lentil soup' } }), 'Anna'))
      .toBe('trainer.bubble.recipe {"name":"Anna","title":"Red lentil soup"}');
    expect(bubbleLine(t, msg({ cardType: 'meal_plan', body: {} }), 'Anna')).toBe('trainer.bubble.planUntitled {"name":"Anna"}');
    expect(bubbleLine(t, msg({ cardType: 'shopping_items', body: { items: [{ name: 'Oats' }, { name: 'Kefir' }] } }), 'Anna'))
      .toBe('trainer.bubble.items {"name":"Anna","count":2,"items":"Oats, Kefir"}');
    expect(bubbleLine(t, msg({ kind: 'text', cardType: null, body: { text: 'Well done today' } }), 'Anna'))
      .toBe('trainer.bubble.message {"name":"Anna","text":"Well done today"}');
  });

  it('names the day only when the trainer picked one', () => {
    const withDay = msg({ cardType: 'recipe', body: { title: 'Red lentil soup', day: '2026-11-12' } });
    expect(bubbleLine(t, withDay, 'Anna', 'en')).toBe('trainer.bubble.recipeForDay {"name":"Anna","day":"November 12","title":"Red lentil soup"}');
    expect(bubbleLine(t, msg({ cardType: 'recipe', body: { title: 'Red lentil soup', day: 'tonight' } }), 'Anna', 'en'))
      .toBe('trainer.bubble.recipe {"name":"Anna","title":"Red lentil soup"}');
  });
});
