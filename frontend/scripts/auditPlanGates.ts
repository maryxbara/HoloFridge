/**
 * Temporary audit script: prints the effective gate for every feature key so the
 * Free / Standard / Premium matrix can be verified after removing the Family plan.
 */
import {
  LIMIT_PERIOD_ORDER,
  PLAN_ENTITLEMENTS,
  type FeatureKey,
  type PlanId,
} from '../src/features/subscription/plans';
import { getRequiredPlan, canUseFeature } from '../src/features/subscription/entitlements';

const plans: PlanId[] = ['free', 'standard', 'premium'];
const keys = Object.keys(PLAN_ENTITLEMENTS.premium) as FeatureKey[];

console.log('feature | requiredPlan | free | standard | premium');
console.log('---|---|---|---|---');
for (const k of keys) {
  const cells = plans.map((p) => {
    const r = canUseFeature(p, k);
    const limits = PLAN_ENTITLEMENTS[p]?.[k]?.limits;
    const caps = limits
      ? LIMIT_PERIOD_ORDER.filter((period) => limits[period] != null)
          .map((period) => `${limits[period]}/${period}`)
          .join(' ')
      : '';
    return r.allowed ? (caps ? `open(${caps})` : 'open') : `LOCKED->${r.requiredPlan}`;
  });
  console.log(`${k} | ${getRequiredPlan(k)} | ${cells.join(' | ')}`);
}

const premiumLocked = keys.filter((k) => !canUseFeature('premium', k).allowed);
const missingOnAnyPlan = plans.flatMap((p) =>
  keys.filter((k) => PLAN_ENTITLEMENTS[p]?.[k] === undefined).map((k) => `${p}:${k}`),
);
const badRequired = keys.filter((k) => !plans.includes(getRequiredPlan(k)));

console.log('\n--- invariants ---');
console.log('features locked for premium (must be empty):', premiumLocked);
console.log('feature keys missing from a plan (must be empty):', missingOnAnyPlan);
console.log('requiredPlan outside free/standard/premium (must be empty):', badRequired);
console.log('plans defined in matrix:', Object.keys(PLAN_ENTITLEMENTS));
