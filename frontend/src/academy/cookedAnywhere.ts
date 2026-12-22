/**
 * 26 Nov 2026 (Mariia: "I already passed the task of the day but it did not
 * update"): a dish cooked to the end in any recipe's Cook mode counts for the
 * day's open cook node (Day 3 "First dish" and the like). Before, only the
 * Academy's own cook screen recorded it, so cooking from a recipe left the
 * path on the same day. Fill and Rescue keep their own rules.
 */

import type { AcademyPathNode } from './content/schema';
import { currentNode } from './pathView';
import { localDate, type AcademyState, type Completion } from './lesson';
import { useAcademyStore } from './useAcademyStore';

/** The open cook node a finished dish completes today, or null. */
export function cookNodeForDish(state: AcademyState | null, pending: readonly Pick<Completion, 'node_id'>[]): AcademyPathNode | null {
  if (!state) return null;
  const node = currentNode(state.today, [...state.completions, ...pending]);
  if (!node || node.kind !== 'cook' || node.task) return null;
  return node;
}

export async function completeCookedDish(): Promise<void> {
  const store = useAcademyStore.getState();
  const node = cookNodeForDish(store.state, store.pending);
  if (!node) return;
  await store.complete(node, localDate()).catch(() => null);
}
