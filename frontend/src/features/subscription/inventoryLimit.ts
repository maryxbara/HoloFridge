/**
 * Inventory Limit Error
 * Thrown by the inventory store when a user tries to add a new product beyond
 * the limit allowed by their plan (`inventory.manual_add`). Screens catch this
 * to surface an upgrade prompt instead of a false success.
 */

import type { PlanId } from './plans';

export class InventoryLimitError extends Error {
  /** Discriminator so it survives across module boundaries / serialization. */
  readonly isInventoryLimit = true;
  readonly limit: number;
  readonly requiredPlan?: PlanId;

  constructor(limit: number, requiredPlan?: PlanId) {
    super('INVENTORY_LIMIT_REACHED');
    this.name = 'InventoryLimitError';
    this.limit = limit;
    this.requiredPlan = requiredPlan;
  }
}

export function isInventoryLimitError(error: unknown): error is InventoryLimitError {
  return (
    !!error &&
    typeof error === 'object' &&
    (error as { isInventoryLimit?: boolean }).isInventoryLimit === true
  );
}
