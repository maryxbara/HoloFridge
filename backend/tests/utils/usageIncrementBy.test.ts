/**
 * Tests for the counter that is charged in meals rather than in requests.
 *
 * `mealplan.personal_generate` counts the meals a model actually wrote, so one
 * message can consume twenty-one. Everything here is about that number being
 * honest: a plan charged once would make the monthly cap meaningless, and a
 * plan charged for meals it did not generate would take a month from someone
 * who never spent it.
 */

jest.mock('../../src/utils/logger', () => ({
  logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() },
}));

jest.mock('../../src/config/supabase', () => {
  const rpc = jest.fn(() => Promise.resolve({ data: 1, error: null }));
  return {
    __rpc: rpc,
    supabase: { rpc, from: jest.fn() },
  };
});

import { incrementUsageServerBy } from '../../src/utils/userTier';
import * as supabaseModule from '../../src/config/supabase';

const rpc = (supabaseModule as any).__rpc as jest.Mock;

beforeEach(() => {
  jest.clearAllMocks();
  rpc.mockResolvedValue({ data: 1, error: null });
});

describe('incrementUsageServerBy', () => {
  it('charges one unit per generated meal', async () => {
    await incrementUsageServerBy('user-1', 'mealplan.personal_generate', 21, 'monthly');

    expect(rpc).toHaveBeenCalledTimes(21);
  });

  it('writes nothing when no meal was generated', async () => {
    await incrementUsageServerBy('user-1', 'mealplan.personal_generate', 0, 'monthly');

    expect(rpc).not.toHaveBeenCalled();
  });

  it('writes nothing for a negative count rather than crediting the user', async () => {
    await incrementUsageServerBy('user-1', 'mealplan.personal_generate', -5, 'monthly');

    expect(rpc).not.toHaveBeenCalled();
  });

  it('refuses to spend a month in one call when a caller miscounts', async () => {
    await incrementUsageServerBy('user-1', 'mealplan.personal_generate', 5000, 'monthly');

    // Clamped to the ceiling, which sits just above a full 21-meal plan.
    expect(rpc.mock.calls.length).toBeLessThanOrEqual(25);
    expect(rpc.mock.calls.length).toBeGreaterThan(0);
  });

  it('charges the feature and period it was given', async () => {
    await incrementUsageServerBy('user-1', 'mealplan.personal_generate', 2, 'monthly');

    for (const call of rpc.mock.calls) {
      expect(call[0]).toBe('increment_usage_counter');
      expect(call[1].p_user_id).toBe('user-1');
      expect(call[1].p_feature_key).toBe('mealplan.personal_generate');
      expect(call[1].p_period).toBe('monthly');
    }
  });
});
