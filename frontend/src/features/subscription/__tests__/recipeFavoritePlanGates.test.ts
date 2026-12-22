/**
 * ♥ favourite and 📅 add to plan are Standard (Mariia, 2 Nov). The recipe
 * screens gate on these two matrix rows instead of "any paid plan", so Free
 * lands on Pricing for Standard and every paid plan keeps both.
 */

import { canUseFeature, getRequiredPlan } from '../entitlements';

describe.each(['recipes.favorite', 'recipes.meal_plan'] as const)('%s', (feature) => {
  // 2 Dec 2026: Free has a small cap (3), more with a Holo film; past it, Standard.
  it('is open on Free with a cap of 3, then names Standard', () => {
    expect(canUseFeature('free', feature).allowed).toBe(true);
    expect(canUseFeature('free', feature, { [feature]: 3 })).toMatchObject({ allowed: false, reason: 'limit_reached', requiredPlan: 'standard', limit: 3 });
    expect(getRequiredPlan(feature)).toBe('free');
  });

  it.each(['standard', 'premium'] as const)('is open on %s', (plan) => {
    expect(canUseFeature(plan, feature).allowed).toBe(true);
  });
});
