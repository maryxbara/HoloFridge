import { planReply } from '../../src/plans/planReply.js';
import { detectPlanAsk } from '../../src/plans/planIntent.js';

describe('planReply', () => {
  it('answers a training ask in the user language with a Legram plan card', async () => {
    const ask = detectPlanAsk('Склади план тренувань для сили вдома 3 дні')!;
    const r = await planReply(ask, 'ua', async () => []);
    expect(r.message).toContain('Legram');
    expect(r.cards[0]).toMatchObject({ type: 'training_plan', plan: { goal: 'strength', place: 'bodyweight' }, source: { count: 318 } });
  });

  it('says so when no recipe fits instead of an empty week', async () => {
    const ask = detectPlanAsk('meal plan 1800 kcal')!;
    const r = await planReply(ask, 'en', async () => []);
    expect(r.cards).toHaveLength(0);
    expect(r.message).toBe('I have no plan that fits that yet.');
  });

  it('fills a meal week from the recipes it is given', async () => {
    const rows = ['breakfast', 'lunch', 'dinner'].flatMap((slot) =>
      Array.from({ length: 10 }, (_, i) => ({ id: `${slot}${i}`, title: `${slot} ${i}`, meal_type: slot, calories: 400 + i * 40, protein: 20 })),
    );
    const r = await planReply(detectPlanAsk('meal plan 1800 kcal')!, 'de', async () => rows);
    expect(r.cards[0]).toMatchObject({ type: 'meal_plan' });
    expect((r.cards[0] as any).week.days).toHaveLength(7);
  });
});
