/**
 * A week plan the recipe base may not build: below the plan that includes base
 * plans the answer is a plan lock the app turns into Pricing, not a "limit
 * reached" that would promise a reset that never comes.
 */

jest.mock('../../src/utils/logger', () => ({
  logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() },
}));
jest.mock('../../src/config/supabase', () => ({ supabase: { from: () => { throw new Error('no db'); } } }));

import { baseGenerateRefusal } from '../../src/services/holoMainChatService';

describe('baseGenerateRefusal', () => {
  it('a plan without base plans gets 403 feature_locked naming Premium', () => {
    expect(baseGenerateRefusal({ allowed: false, reason: 'plan_locked', requiredPlan: 'premium', planId: 'free' })).toEqual({
      status: 403,
      body: {
        success: false,
        error: 'feature_locked',
        featureKey: 'mealplan.base_generate',
        requiredPlan: 'premium',
        message: 'This feature requires the premium plan.',
      },
    });
  });

  it('a spent allowance keeps the 429 with its numbers and period', () => {
    expect(baseGenerateRefusal({ allowed: false, reason: 'limit_reached', limit: 3, used: 3, period: 'daily' })).toEqual({
      status: 429,
      body: {
        success: false,
        error: 'Meal plan limit reached',
        code: 'usage_limit_reached',
        feature: 'mealplan.base_generate',
        limit: 3,
        used: 3,
        period: 'daily',
      },
    });
  });
});
