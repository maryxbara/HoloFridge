/**
 * LEGRAM macro challenges: what a card must carry before Accept can change a
 * goal, and the on-target rule the client and the trainer both see.
 */
jest.mock('../../src/config/supabase', () => ({ supabase: { from: jest.fn(), rpc: jest.fn() } }));

import { goalOfBody, onTarget, shiftDay } from '../../src/bridge/goalChallenge';
import { MessageCreatedPayload } from '../../src/bridge/contract';

const body = {
  text: null, title: 'Protein week', minutes: null, protein_g: 140, kcal: 1862, image_url: null,
  recipe_id: null, holo_recipe_id: null, plan_id: null, days: 7, meals: null, fridge_meals: null,
  items: null, meals_logged: null, steps: null, active_minutes: null, workouts: null, note: null,
  goal: { period: 'week', kcal: 1862, protein_g: 140, fat_g: 58, carbs_g: 195 },
};

describe('macro goal cards', () => {
  it('the contract accepts a macro_goal card, and every other card still parses without goal', () => {
    const base = {
      message_id: '0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b', thread_id: '0c0c0c0c-0c0c-4c0c-8c0c-0c0c0c0c0c0c',
      sender: 'trainer', kind: 'card', reply_to_id: null, client_action: null, created_at: '2026-11-23T08:04:00+00:00',
    };
    expect(MessageCreatedPayload.safeParse({ ...base, card_type: 'macro_goal', body }).success).toBe(true);
    const { goal: _goal, ...plain } = body;
    expect(MessageCreatedPayload.safeParse({ ...base, card_type: 'recipe', body: plain }).success).toBe(true);
  });

  it('reads the numbers, the length and the name off the card', () => {
    expect(goalOfBody(body)).toEqual({ kcal: 1862, protein_g: 140, fat_g: 58, carbs_g: 195, days: 7, title: 'Protein week' });
  });

  it('refuses a card without numbers or with a daily kcal outside 800–6000', () => {
    expect(goalOfBody({ ...body, goal: null })).toBeNull();
    expect(goalOfBody({ ...body, goal: { ...body.goal, kcal: 500 } })).toBeNull();
  });

  it('on target: kcal within 10 % and protein at least 90 %', () => {
    const g = { kcal: 1862, protein_g: 140, fat_g: 58, carbs_g: 195 };
    expect(onTarget(g, 1818, 130)).toBe(true);
    expect(onTarget(g, 1818, 96)).toBe(false);
    expect(onTarget(g, 2200, 150)).toBe(false);
  });

  it('counts calendar days across a month end', () => {
    expect(shiftDay('2026-11-30', 1)).toBe('2026-12-01');
  });
});
