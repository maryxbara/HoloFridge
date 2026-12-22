jest.mock('@/utils/storage', () => ({ zustandStorage: { getItem: async () => null, setItem: async () => undefined, removeItem: async () => undefined } }));
import { EXERCISE_MEDIA } from '../exerciseMedia';
import { exerciseMedia } from '@/components/trainings/ExerciseMotion';
import { useActivePlan } from '../plans';
import names from '../exerciseNames.json';

describe('Legram exercise photos', () => {
  it('has a start and an end photo for every exercise the plans name', () => {
    const refs = Object.keys(names as Record<string, unknown>);
    // 3 Dec 2026: 309 library names in 15 languages; photos bundled (210) or from legramcoach.com.
    expect(refs.length).toBe(309);
    for (const r of refs) expect(exerciseMedia(r)).toHaveLength(2);
    expect(Object.keys(EXERCISE_MEDIA)).toHaveLength(210);
  });
});

describe('saved plans', () => {
  const plan: any = { id: 'tp_x', goal: 'fitness', level: 'beginner', place: 'gym', days_per_week: 3, weeks: 8, days: [{ kind: 'full', items: [], minutes: 40 }] };
  it('the heart keeps a plan, and a second tap lets it go', () => {
    useActivePlan.getState().toggleSaved(plan, { title: 'Legram exercise library', count: 318 });
    expect(useActivePlan.getState().saved.map((x) => x.plan.id)).toEqual(['tp_x']);
    useActivePlan.getState().toggleSaved(plan);
    expect(useActivePlan.getState().saved).toEqual([]);
  });
});

describe('Legram titles in the trainer language (3 Dec 2026)', () => {
  it('finds the library exercise from a Ukrainian title and names it in the app language', () => {
    const { exerciseRef, exerciseTitle } = jest.requireActual('../plans');
    expect(exerciseRef('Планка')).toBe('ex_038');
    expect(exerciseTitle('Російські скручування', 'de')).toBe('Russian Twist');
    expect(exerciseTitle('Anything', 'pl', 'ex_269')).toBe('Russian twist');
    expect(exerciseTitle('My own drill', 'de')).toBe('My own drill');
  });
});
