/**
 * Shopping Limit Error
 * Thrown by the shopping list store when an add would take the user's unticked
 * items past the limit allowed by their plan (`shopping.manual_add`). Screens
 * catch this to open the plan upgrade instead of a false success.
 */

import type { PlanId } from './plans';

export class ShoppingLimitError extends Error {
  /** Discriminator so it survives across module boundaries / serialization. */
  readonly isShoppingLimit = true;
  readonly limit: number;
  readonly requiredPlan?: PlanId;

  constructor(limit: number, requiredPlan?: PlanId) {
    super('SHOPPING_LIMIT_REACHED');
    this.name = 'ShoppingLimitError';
    this.limit = limit;
    this.requiredPlan = requiredPlan;
  }
}

export function isShoppingLimitError(error: unknown): error is ShoppingLimitError {
  return (
    !!error &&
    typeof error === 'object' &&
    (error as { isShoppingLimit?: boolean }).isShoppingLimit === true
  );
}
