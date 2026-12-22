/**
 * Store product id templating.
 *
 * The App Store / Play Console SKUs are named after the plan and billing
 * interval they sell, so the id is derivable on both sides of the wire. The
 * client builds the id to start a purchase (frontend purchaseService), and the
 * server rebuilds it to check that the receipt it is handed really is for the
 * plan being claimed.
 */

import type { PlanId } from './userTier.js';

export type BillingInterval = 'monthly' | 'yearly';

const BUNDLE_ID = 'com.holofridge.app';

export function getStoreProductId(planId: PlanId | string, billingInterval: BillingInterval | string): string {
  return `${BUNDLE_ID}.${planId}.${billingInterval}`;
}

const PAID_PLANS = ['standard', 'premium'] as const;
const BILLING_INTERVALS: BillingInterval[] = ['monthly', 'yearly'];

/**
 * The plan and interval a store product id sells — the inverse of
 * getStoreProductId, so a renewal is mapped by the same rule a purchase is
 * checked by. Null for anything that is not one of our SKUs.
 */
export function parseStoreProductId(
  productId: string | null | undefined,
): { planId: (typeof PAID_PLANS)[number]; billingInterval: BillingInterval } | null {
  if (!productId) return null;
  for (const planId of PAID_PLANS) {
    for (const billingInterval of BILLING_INTERVALS) {
      if (getStoreProductId(planId, billingInterval) === productId) return { planId, billingInterval };
    }
  }
  return null;
}
