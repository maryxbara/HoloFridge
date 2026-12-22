jest.mock('@/utils/storage', () => ({ zustandStorage: { getItem: () => null, setItem: () => undefined, removeItem: () => undefined } }));

import {
  canContinue,
  EMPTY_ANSWERS,
  summaryChipKey,
  summaryChips,
  toggle,
  toUserSettings,
} from '../setup';

describe('first-run setup (pure)', () => {
  it('toggle adds then removes, keeping order', () => {
    expect(toggle(['nuts'], 'dairy')).toEqual(['nuts', 'dairy']);
    expect(toggle(['nuts', 'dairy'], 'nuts')).toEqual(['dairy']);
  });

  it('household and diet are required, goals are optional', () => {
    expect(canContinue('household', EMPTY_ANSWERS)).toBe(false);
    expect(canContinue('household', { ...EMPTY_ANSWERS, household: 'two' })).toBe(true);
    expect(canContinue('diet', EMPTY_ANSWERS)).toBe(false);
    expect(canContinue('diet', { ...EMPTY_ANSWERS, diet: 'everything' })).toBe(true);
    expect(canContinue('goals', EMPTY_ANSWERS)).toBe(true);
  });

  it('summary chips follow the mockup: household, diet, "No dairy", goals; "everything" hidden', () => {
    const chips = summaryChips({ household: 'two', diet: 'vegetarian', avoid: ['dairy'], goals: ['waste_less'] });
    expect(chips.map(summaryChipKey)).toEqual([
      'onboarding.setup.household.two.title',
      'onboarding.setup.diet.options.vegetarian',
      'onboarding.setup.diet.avoidNo.dairy',
      'onboarding.setup.goals.options.waste_less',
    ]);
    expect(summaryChips({ household: 'one', diet: 'everything', avoid: [], goals: [] }).map(summaryChipKey)).toEqual([
      'onboarding.setup.household.one.title',
    ]);
  });

  it('maps answers onto the existing user settings', () => {
    expect(toUserSettings({ household: 'family', diet: 'vegan', avoid: ['nuts', 'dairy'], goals: [] })).toEqual({
      defaultServings: 4,
      dietType: 'vegan',
      allergies: ['peanuts', 'treeNuts', 'dairy'],
    });
    // "Everything" leaves dietType alone; the Recipes diet-goal styles map to their goal keys.
    expect(toUserSettings({ household: 'one', diet: 'everything', avoid: [], goals: [] })).toEqual({ defaultServings: 1 });
    expect(toUserSettings({ ...EMPTY_ANSWERS, diet: 'high_protein' })).toEqual({ dietType: 'high_protein' });
  });
});

describe('onboarding store', () => {
  it('records answers and hands the fill action over once', () => {
    const { useOnboardingStore } = require('../useOnboardingStore');
    const s = useOnboardingStore.getState();
    s.setHousehold('two');
    s.setDiet('vegetarian');
    s.toggleAvoid('dairy');
    s.toggleGoal('waste_less');
    s.toggleGoal('save_money');
    s.toggleGoal('save_money');
    expect(useOnboardingStore.getState()).toMatchObject({
      household: 'two',
      diet: 'vegetarian',
      avoid: ['dairy'],
      goals: ['waste_less'],
      completedAt: null,
    });
    s.complete('receipt');
    expect(useOnboardingStore.getState().completedAt).not.toBeNull();
    expect(useOnboardingStore.getState().takePendingFillAction()).toBe('receipt');
    expect(useOnboardingStore.getState().takePendingFillAction()).toBeNull();
  });
});
