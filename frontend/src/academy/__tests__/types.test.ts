/**
 * The Day 21 gift opens one Premium feature for 7 days, so every gift key must
 * be a real tier-matrix key that Premium has and Free and Standard don't
 * (decision 9: Standard users see all four). The SQL side of these lists is
 * pinned in backend/tests/academy/schema.test.ts.
 */
import { PLAN_ENTITLEMENTS, type FeatureKey } from '../../features/subscription/plans';
import { ACADEMY_GIFT_FEATURES, ACADEMY_PATH_DAYS } from '../types';

describe('Academy gift features', () => {
  // scan.barcode stays a valid key for gifts claimed before 14 Dec 2026, but is on every plan now.
  it.each([...ACADEMY_GIFT_FEATURES].filter((k) => k !== 'scan.barcode'))('%s is Premium-only', (key) => {
    const feature: FeatureKey = key;
    expect(PLAN_ENTITLEMENTS.premium[feature]?.allowed).toBe(true);
    expect(PLAN_ENTITLEMENTS.standard[feature]?.allowed).toBe(false);
    expect(PLAN_ENTITLEMENTS.free[feature]?.allowed).toBe(false);
  });

  it('the path is 21 days', () => {
    expect(ACADEMY_PATH_DAYS).toBe(21);
  });
});
