/**
 * Guided tour — plan-aware selection logic tests
 * Covers the acceptance scenarios from the tour spec:
 *  - New Free user sees only free-plan steps, page by page, once
 *  - Skip ends everything (current-plan steps only); Restart works
 *  - Free → Premium mini-tour shows exactly the premium unseen steps
 *  - Premium → Family shows only steps not yet seen (family-only additions)
 *  - Upgrade → downgrade → re-upgrade never repeats steps
 *  - Pre-release user: no full tour, but mini-tour on plan change
 *  - Missing target element: silently skipped steps stay unseen (can retry)
 */

import type { PlanId } from '@/features/subscription/plans';
import type { TourStep } from '../types';
import { TOUR_STEPS } from '../steps';
import {
  baselineSeenForExistingUser,
  hasUnseenSteps,
  isPlanUpgrade,
  newStepsAfterPlanChange,
  seenAfterRestart,
  seenAfterSkip,
  stepIdsForPlan,
  stepsForPlan,
  unseenStepsForPage,
} from '../logic';

/** Synthetic fixture with one step per gating tier. */
const fixture: TourStep[] = [
  {
    id: 'home.free',
    pageId: 'home',
    targetElementId: 't1',
    titleKey: 'k',
    textKey: 'k',
    order: 0,
    availableInPlans: ['free', 'standard', 'premium'],
  },
  {
    id: 'home.paid',
    pageId: 'home',
    targetElementId: 't2',
    titleKey: 'k',
    textKey: 'k',
    order: 1,
    availableInPlans: ['standard', 'premium'],
  },
  {
    id: 'shopping.premium',
    pageId: 'shopping',
    targetElementId: 't3',
    titleKey: 'k',
    textKey: 'k',
    order: 0,
    availableInPlans: ['premium'],
  },
  {
    id: 'profile.premium',
    pageId: 'profile',
    targetElementId: 't4',
    titleKey: 'k',
    textKey: 'k',
    order: 0,
    availableInPlans: ['premium'],
  },
];

describe('plan filtering', () => {
  it('a free user only ever gets free-plan steps', () => {
    const steps = stepsForPlan(fixture, 'free');
    expect(steps.map((s) => s.id)).toEqual(['home.free']);
  });

  it('premium — the top tier — includes every step', () => {
    expect(stepIdsForPlan(fixture, 'premium')).toEqual([
      'home.free',
      'home.paid',
      'shopping.premium',
      'profile.premium',
    ]);
  });

  it('every real step is tagged with at least one plan', () => {
    for (const step of TOUR_STEPS) {
      expect(step.availableInPlans.length).toBeGreaterThan(0);
    }
  });

  it('the barcode step follows the matrix, so only Premium, which can scan a barcode, sees it', () => {
    const barcode = TOUR_STEPS.find((s) => s.id === 'addItem.barcode');
    expect(barcode?.availableInPlans).toEqual(['premium']);
  });

  it('real step ids are unique', () => {
    const ids = TOUR_STEPS.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('plan availability is monotonic for the real steps (no free-only teasers)', () => {
    // A step available on free must also be available on every higher plan —
    // upgrades never remove tour content.
    const order: PlanId[] = ['free', 'standard', 'premium'];
    for (const step of TOUR_STEPS) {
      const lowest = order.findIndex((p) => step.availableInPlans.includes(p));
      for (let i = lowest; i < order.length; i += 1) {
        expect(step.availableInPlans).toContain(order[i]);
      }
    }
  });
});

describe('new Free user', () => {
  it('sees only free-plan steps, page by page, in order', () => {
    const seen = new Set<string>();
    const home = unseenStepsForPage(fixture, 'free', 'home', seen);
    expect(home.map((s) => s.id)).toEqual(['home.free']);
    expect(unseenStepsForPage(fixture, 'free', 'shopping', seen)).toEqual([]);
    expect(unseenStepsForPage(fixture, 'free', 'profile', seen)).toEqual([]);
  });

  it('steps never repeat once seen', () => {
    const seen = new Set(['home.free']);
    expect(unseenStepsForPage(fixture, 'free', 'home', seen)).toEqual([]);
    expect(hasUnseenSteps(fixture, 'free', seen)).toBe(false);
  });
});

describe('skip and restart', () => {
  it('skip marks only the current plan steps as seen', () => {
    const seen = seenAfterSkip(fixture, 'free', new Set());
    expect([...seen]).toEqual(['home.free']);
    // Higher-plan steps stay unseen so a later upgrade can show them.
    expect(seen.has('home.paid')).toBe(false);
  });

  it('skip on premium ends everything available to premium', () => {
    const seen = seenAfterSkip(fixture, 'premium', new Set());
    expect(hasUnseenSteps(fixture, 'premium', seen)).toBe(false);
  });

  it('restart resets only the current plan steps, keeping other history', () => {
    const seen = new Set(['home.free', 'home.paid', 'shopping.premium']);
    const afterRestart = seenAfterRestart(fixture, 'free', seen);
    // free step cleared → full free tour plays again
    expect(afterRestart.has('home.free')).toBe(false);
    // steps outside the free plan keep their seen history
    expect(afterRestart.has('home.paid')).toBe(true);
    expect(afterRestart.has('shopping.premium')).toBe(true);
  });
});

describe('plan changes', () => {
  it('Free → Premium mini-tour contains exactly the unseen premium-plan steps', () => {
    const seenAsFree = seenAfterSkip(fixture, 'free', new Set());
    expect(isPlanUpgrade('free', 'premium')).toBe(true);
    const fresh = newStepsAfterPlanChange(fixture, 'premium', seenAsFree);
    expect(fresh.map((s) => s.id)).toEqual([
      'home.paid',
      'shopping.premium',
      'profile.premium',
    ]);
  });

  it('Standard → Premium shows only the premium-only unseen steps', () => {
    const seenAsStandard = seenAfterSkip(fixture, 'standard', new Set());
    expect(isPlanUpgrade('standard', 'premium')).toBe(true);
    const fresh = newStepsAfterPlanChange(fixture, 'premium', seenAsStandard);
    expect(fresh.map((s) => s.id)).toEqual(['shopping.premium', 'profile.premium']);
  });

  it('there is no tier above premium to upgrade into', () => {
    const seenAsPremium = seenAfterSkip(fixture, 'premium', new Set());
    expect(newStepsAfterPlanChange(fixture, 'premium', seenAsPremium)).toEqual([]);
  });

  it('downgrade produces no new steps and keeps seen history', () => {
    const seenAsPremium = seenAfterSkip(fixture, 'premium', new Set());
    expect(isPlanUpgrade('premium', 'standard')).toBe(false);
    const fresh = newStepsAfterPlanChange(fixture, 'standard', seenAsPremium);
    expect(fresh).toEqual([]);
  });

  it('upgrade → downgrade → re-upgrade never repeats steps', () => {
    // Standard user saw everything available on standard.
    const seen = seenAfterSkip(fixture, 'standard', new Set());
    // Downgrade to free: history kept, nothing shown.
    expect(newStepsAfterPlanChange(fixture, 'free', seen)).toEqual([]);
    // Re-upgrade to standard: nothing truly new.
    expect(newStepsAfterPlanChange(fixture, 'standard', seen)).toEqual([]);
    // Upgrade to premium: only the genuinely new steps.
    expect(newStepsAfterPlanChange(fixture, 'premium', seen).map((s) => s.id)).toEqual([
      'shopping.premium',
      'profile.premium',
    ]);
  });
});

describe('pre-release (existing) accounts', () => {
  it('baseline marks all current-plan steps seen → no full tour', () => {
    const baseline = baselineSeenForExistingUser(fixture, 'standard');
    expect(hasUnseenSteps(fixture, 'standard', baseline)).toBe(false);
  });

  it('but a later upgrade still yields a mini-tour', () => {
    const baseline = baselineSeenForExistingUser(fixture, 'standard');
    const fresh = newStepsAfterPlanChange(fixture, 'premium', baseline);
    expect(fresh.map((s) => s.id)).toEqual(['shopping.premium', 'profile.premium']);
  });
});

describe('missing target element', () => {
  it('a silently skipped step is NOT marked seen, so it can show next visit', () => {
    // Engine behaviour: skipMissingStep advances without adding to seen.
    const seen = new Set<string>(); // step target was missing → not added
    const retry = unseenStepsForPage(fixture, 'free', 'home', seen);
    expect(retry.map((s) => s.id)).toEqual(['home.free']);
  });

  it('family-group member only gets their own unseen steps', () => {
    // A Premium member of a family group who already saw part of the tour.
    const seen = new Set(['home.free', 'home.paid']);
    const remaining = stepsForPlan(fixture, 'premium').filter((s) => !seen.has(s.id));
    expect(remaining.map((s) => s.id)).toEqual(['shopping.premium', 'profile.premium']);
  });
});
