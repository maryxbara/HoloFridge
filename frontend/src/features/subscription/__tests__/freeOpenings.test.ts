/**
 * Opened for Free (Mariia, 2 Nov): recipe items onto the list, list items into
 * the fridge, and the saved money and kg. None of them calls a model. The full
 * insights and the AI report stay locked.
 */

import { canUseFeature } from '@/features/subscription/entitlements';
import type { PlanId } from '@/features/subscription/plans';

const plans: PlanId[] = ['free', 'standard', 'premium'];

describe.each(plans)('%s', (plan) => {
  it.each(['shopping.add_from_recipe', 'shopping.add_to_fridge', 'analytics.saved_money_kg'])('can use %s', (key) => {
    expect(canUseFeature(plan, key).allowed).toBe(true);
  });
});

describe('free', () => {
  it.each(['analytics.full_insights', 'analytics.report_ai'])('still cannot use %s', (key) => {
    expect(canUseFeature('free', key).allowed).toBe(false);
  });
});
