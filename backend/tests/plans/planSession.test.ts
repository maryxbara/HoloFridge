import { describe, it, expect } from '@jest/globals';
import { detectPlanAsk } from '../../src/plans/planIntent.js';
import { buildSession, detectFocus } from '../../src/plans/planSession.js';
import { planReply } from '../../src/plans/planReply.js';

describe('one session for a muscle group (25 Nov 2026)', () => {
  it('reads the muscle group in several languages', () => {
    expect(detectFocus('Дай мені план тренування для спини на один день')).toBe('back');
    expect(detectFocus('chest workout at the gym')).toBe('chest');
    expect(detectFocus('тренировка на ноги')).toBe('legs');
    expect(detectFocus('Trainingsplan für den Rücken')).toBe('back');
    expect(detectFocus('ćwiczenia na pośladki')).toBe('glutes');
    expect(detectFocus('тренування на прес')).toBe('core');
    expect(detectFocus('a meal plan for 1800 kcal')).toBeNull();
  });

  it('a back plan for one day is one session, not a programme', () => {
    const ask = detectPlanAsk('Дай мені план тренування для спини на один день')!;
    expect(ask.kind).toBe('training');
    expect(ask.focus).toBe('back');
    expect(ask.single).toBe(true);
  });

  it('a workout word with a muscle group is enough', () => {
    const ask = detectPlanAsk('leg workout')!;
    expect(ask?.kind).toBe('training');
    expect(ask.single).toBe(true);
  });

  it('weeks or days per week keep the programme', () => {
    const ask = detectPlanAsk('training plan for back 3 times a week')!;
    expect(ask.single).toBe(false);
  });

  it('builds a back session from back exercises the place allows', () => {
    const s = buildSession({ focus: 'back', place: 'gym' })!;
    expect(s.days).toHaveLength(1);
    expect(s.days[0].kind).toBe('back');
    expect(s.days[0].items.length).toBeGreaterThanOrEqual(4);
    expect(new Set(s.days[0].items.map((i) => i.ref)).size).toBe(s.days[0].items.length);
    const home = buildSession({ focus: 'chest', place: 'bodyweight' });
    expect(home?.days[0].items.length).toBeGreaterThanOrEqual(3);
  });

  it('the chat answer carries the session card', async () => {
    const r = await planReply(detectPlanAsk('back workout for today')!, 'ua', async () => []);
    expect(r.cards[0].type).toBe('training_plan');
    expect((r.cards[0] as any).plan.days_per_week).toBe(1);
    expect(r.message).toContain('Legram');
  });

  it('meal plans use translated titles', async () => {
    const rows = ['breakfast', 'lunch', 'dinner'].flatMap((m) => Array.from({ length: 8 }, (_, i) => ({ id: `${m}${i}`, title: `EN ${m}`, meal_type: m, calories: 400 + i * 20, protein: 30 })));
    const r = await planReply(detectPlanAsk('meal plan 1800 kcal')!, 'ua', async () => rows, async (ids) => new Map(ids.map((id) => [id, `UA ${id}`])));
    expect((r.cards[0] as any).week.days[0].meals[0].recipe.title).toMatch(/^UA /);
  });
});
