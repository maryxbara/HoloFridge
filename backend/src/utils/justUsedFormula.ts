/**
 * "Just Used" consumption formula
 *
 * Single source of truth for how much of a product ends up on the "Just Used"
 * shelf after the user consumes/cooks part of it.
 *
 * RULE (applies to ALL product types and ALL amounts):
 * "Just Used" receives ONLY the remainder of the units the user physically
 * opened/touched — never the untouched (sealed) stock.
 *
 * Universal formula:
 *   unitSize      = size of one discrete unit
 *                     • 1 for countables (pcs)
 *                     • package size for packaged goods (e.g. 1000 g bag, 1000 ml bottle)
 *                     • total amount for bulk/uncountable items with no packaging
 *   usedAmount    = amount consumed now (same unit as unitSize)
 *   openRemainder = amount already sitting in "Just Used" for this product (0 if none)
 *   sealedStock   = untouched stock still in normal inventory (same unit as unitSize)
 *
 * Steps:
 *   1. Consume from openRemainder FIRST.
 *   2. If any usedAmount remains, open whole new units from sealed stock; the
 *      leftover of those opened units becomes the new openRemainder.
 *   3. "Just Used" amount = openRemainder. Sealed stock NEVER moves to "Just Used".
 *
 * NOTE: This module is mirrored in `frontend/src/utils/justUsedFormula.ts`.
 * Keep the two implementations in sync.
 */

/** Rounding tolerance — a remainder smaller than this is treated as 0 (no phantom crumbs). */
export const JUST_USED_EPSILON = 0.01;

export interface JustUsedConsumptionInput {
  /**
   * Size of one discrete/sealed unit. Must be > 0.
   *   • countables (pcs): 1
   *   • packaged goods: package size (e.g. 1000 for a 1000 ml bottle)
   *   • bulk/uncountable with no packaging: the total amount
   * If <= 0, falls back to the total available amount (bulk behavior).
   */
  unitSize: number;
  /** Amount consumed right now, in the same unit as `unitSize`. */
  usedAmount: number;
  /** Amount already on the "Just Used" shelf for this product (opened remainder). Defaults to 0. */
  openRemainder?: number;
  /** Untouched/sealed stock still in normal inventory, same unit as `unitSize`. */
  sealedStock: number;
}

export interface JustUsedConsumptionResult {
  /** New amount that belongs on the "Just Used" shelf (the opened remainder). */
  justUsedAmount: number;
  /** Remaining sealed/untouched stock that stays in normal inventory. */
  sealedStock: number;
  /** Amount actually consumed (capped at what was available). */
  consumed: number;
  /** True when nothing is left anywhere — the product is fully consumed / removed. */
  fullyConsumed: boolean;
}

/** Snap values within EPSILON of zero down to exactly 0 to avoid floating-point crumbs. */
function clampEpsilon(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.abs(value) < JUST_USED_EPSILON ? 0 : value;
}

/**
 * Compute the new "Just Used" amount and remaining sealed stock after consuming
 * `usedAmount` of a product. Pure and side-effect free.
 */
export function computeJustUsedConsumption(
  input: JustUsedConsumptionInput,
): JustUsedConsumptionResult {
  let openRemainder = Math.max(input.openRemainder ?? 0, 0);
  let sealedStock = Math.max(input.sealedStock ?? 0, 0);
  let usedAmount = Math.max(input.usedAmount ?? 0, 0);

  // Bulk fallback: with no meaningful unit size, treat the whole product as a
  // single unit so opening any of it moves the remainder to "Just Used".
  const unitSize =
    input.unitSize > 0 ? input.unitSize : (openRemainder + sealedStock || 1);

  const consumed = Math.min(usedAmount, openRemainder + sealedStock);

  // Step 1 — consume from the already-open remainder first.
  const fromOpen = Math.min(usedAmount, openRemainder);
  openRemainder -= fromOpen;
  usedAmount -= fromOpen;

  // Step 2 — open whole new units from sealed stock to cover the rest.
  // A sub-EPSILON overage past a unit boundary must NOT open an extra unit.
  if (usedAmount > JUST_USED_EPSILON && sealedStock > 0) {
    let touchedUnits = Math.ceil((usedAmount - JUST_USED_EPSILON) / unitSize);
    if (touchedUnits < 1) touchedUnits = 1;

    const openedAmount = Math.min(touchedUnits * unitSize, sealedStock);
    const newRemainder = openedAmount - usedAmount;

    sealedStock = Math.max(sealedStock - openedAmount, 0);
    openRemainder += Math.max(newRemainder, 0);
  }

  openRemainder = clampEpsilon(openRemainder);
  sealedStock = clampEpsilon(sealedStock);

  return {
    justUsedAmount: openRemainder,
    sealedStock,
    consumed: clampEpsilon(consumed),
    fullyConsumed: openRemainder < JUST_USED_EPSILON && sealedStock < JUST_USED_EPSILON,
  };
}
