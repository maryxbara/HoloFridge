import { describe, it, expect } from '@jest/globals';
import { detectPlanAsk } from '../../src/plans/planIntent.js';

describe('detectPlanAsk', () => {
  it('reads a training request in English and Ukrainian', () => {
    expect(detectPlanAsk('Give me a training plan, 3 days a week, I train at home with dumbbells, beginner')).toMatchObject({ kind: 'training', days: 3, place: 'dumbbells', level: 'beginner' });
    expect(detectPlanAsk('Дай план тренувань у спортзалі 4 дні, хочу набрати м’язи')).toMatchObject({ kind: 'training', days: 4, place: 'gym', goal: 'muscle' });
    expect(detectPlanAsk('Trainingsplan für zu Hause, 2 Tage, abnehmen')).toMatchObject({ kind: 'training', days: 2, place: 'bodyweight', goal: 'fat_loss' });
  });
  it('reads a meal plan with its target and diet', () => {
    expect(detectPlanAsk('A vegetarian meal plan for 1800 kcal')).toMatchObject({ kind: 'meals', kcal: 1800, diet: 'vegetarian' });
    expect(detectPlanAsk('План харчування на 2000 ккал з перекусом')).toMatchObject({ kind: 'meals', kcal: 2000, meals: 4 });
  });
  it('leaves other questions alone', () => {
    expect(detectPlanAsk('What can I cook tonight?')).toBeNull();
    expect(detectPlanAsk('Plan my week of dinners')).toBeNull();
  });

  it('reads the Portuguese "plano" and the Dutch "eiwit" (17 Nov)', () => {
    expect(detectPlanAsk('Um plano alimentar rico em proteína para este treino')).toMatchObject({ kind: 'meals', diet: 'high_protein' });
    expect(detectPlanAsk('Plano de treino em casa, 3 dias')).toMatchObject({ kind: 'training', place: 'bodyweight', days: 3 });
    expect(detectPlanAsk('Een eiwitrijk maaltijdplan voor deze training')).toMatchObject({ kind: 'meals', diet: 'high_protein' });
  });
});
