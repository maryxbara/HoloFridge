/**
 * Used Ingredients → stock events (Update inventory).
 *
 * The two buttons on the Used Ingredients preview mean:
 *   keep   "Keep rest in Just Used": the open remainder is used first, then
 *          whole units are opened from sealed stock and what is left of them
 *          moves to the Just Used row (computeJustUsedConsumption).
 *   remove "Remove completely": the used amount comes off the product and any
 *          open remainder on Just Used is discarded.
 *
 * Each product turns into at most three signed amounts, written by the route as
 * one `consume` call, then one `correct` call (sealed → Just Used) and one
 * `discard` call. Amounts are capped at what is there, so stock never goes
 * negative.
 */

import { computeJustUsedConsumption, JUST_USED_EPSILON } from '../utils/justUsedFormula.js';
import { round2 } from './events.js';

export type ConsumeMode = 'keep' | 'remove';

export interface ConsumeRow {
  id: string;
  quantity: number;
  category?: string | null;
}

export interface ConsumeRequest {
  item: ConsumeRow;
  /** The product's open remainder on the Just Used shelf, if it has one. */
  justUsed: ConsumeRow | null;
  /** Amount used now, in the item's unit. */
  used: number;
  /** Size of one sealed unit in the item's unit; null = bulk. */
  unitSize: number | null;
  /** Salt, spices and the like: reduced in place, never moved to Just Used. */
  microUse: boolean;
}

export interface ConsumeStep {
  itemId: string;
  justUsedId: string | null;
  /** Taken from the product row by the consume event. */
  consumeItem: number;
  /** Taken from the open remainder by the consume event. */
  consumeOpen: number;
  /** Moved from the product row onto Just Used by the correct event. */
  moveToOpen: number;
  /** Thrown away from the open remainder by the discard event. */
  discardOpen: number;
}

const tiny = (n: number) => !(n >= JUST_USED_EPSILON);

export function planConsume(req: ConsumeRequest, mode: ConsumeMode): ConsumeStep {
  const qty = Math.max(Number(req.item.quantity) || 0, 0);
  const used = Math.max(Number(req.used) || 0, 0);
  const step: ConsumeStep = { itemId: req.item.id, justUsedId: req.justUsed?.id ?? null, consumeItem: 0, consumeOpen: 0, moveToOpen: 0, discardOpen: 0 };

  // The picked row is itself the open remainder.
  if (req.item.category === 'just_used') {
    step.justUsedId = null;
    step.consumeItem = round2(Math.min(used, qty));
    if (mode === 'remove') step.discardOpen = round2(qty - step.consumeItem);
    return clean(step);
  }

  const open = Math.max(Number(req.justUsed?.quantity) || 0, 0);

  if (mode === 'remove') {
    step.consumeItem = round2(Math.min(used, qty));
    step.consumeOpen = round2(Math.min(used - step.consumeItem, open));
    step.discardOpen = round2(open - step.consumeOpen);
    return clean(step);
  }

  if (req.microUse) {
    step.consumeItem = round2(Math.min(used, qty));
    return clean(step);
  }

  const r = computeJustUsedConsumption({ unitSize: req.unitSize ?? 0, usedAmount: used, openRemainder: open, sealedStock: qty });
  const fromOpen = Math.min(used, open);
  const opened = qty - r.sealedStock;
  step.consumeOpen = round2(fromOpen);
  step.consumeItem = round2(Math.max(r.consumed - fromOpen, 0));
  step.moveToOpen = round2(Math.max(opened - step.consumeItem, 0));
  return clean(step);
}

function clean(step: ConsumeStep): ConsumeStep {
  for (const k of ['consumeItem', 'consumeOpen', 'moveToOpen', 'discardOpen'] as const) {
    if (tiny(step[k])) step[k] = 0;
  }
  return step;
}
