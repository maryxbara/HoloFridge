/**
 * The path screen's rows (screen 01): per unit a banner, its nodes with their
 * state, and the current-node card under the current node. Pure, from the
 * server's day state plus completions the app sent but the server has not
 * confirmed yet.
 *
 * - done: completed.
 * - current: the first open node not done (unit tests are optional and never current).
 * - open: an open day's other nodes, and a unit test once its day is open.
 * - locked: days not open yet, including tomorrow's day after today's is done.
 */

import type { AcademyPathNode, AcademyPathUnit } from './content/schema';
import type { Completion, DayState } from './lesson';
import { PATH } from './path';

export type NodeStatus = 'done' | 'current' | 'open' | 'locked';

export type PathRow =
  | { type: 'unit'; key: string; unit: AcademyPathUnit; done: number; total: number }
  | { type: 'node'; key: string; node: AcademyPathNode; status: NodeStatus; lane: number }
  | { type: 'card'; key: string; node: AcademyPathNode };

/** Horizontal lanes for the winding path: centre, left, centre, right. */
const LANES = [0, -1, 0, 1];

export function nodeStatuses(today: DayState, completions: readonly Pick<Completion, 'node_id'>[]): Map<string, NodeStatus> {
  const done = new Set(completions.map((c) => c.node_id));
  const out = new Map<string, NodeStatus>();
  let currentSet = false;
  for (const unit of PATH.units) {
    for (const n of unit.nodes) {
      if (done.has(n.id)) out.set(n.id, 'done');
      else if (n.day > today.unlocked_day) out.set(n.id, 'locked');
      else if (!currentSet && n.kind !== 'test') {
        out.set(n.id, 'current');
        currentSet = true;
      } else out.set(n.id, 'open');
    }
  }
  return out;
}

export function pathRows(today: DayState, completions: readonly Pick<Completion, 'node_id'>[]): { rows: PathRow[]; currentIndex: number } {
  const status = nodeStatuses(today, completions);
  const rows: PathRow[] = [];
  let currentIndex = -1;
  let lane = 0;
  for (const unit of PATH.units) {
    const done = unit.nodes.filter((n) => status.get(n.id) === 'done').length;
    rows.push({ type: 'unit', key: `unit:${unit.id}`, unit, done, total: unit.nodes.length });
    for (const node of unit.nodes) {
      const s = status.get(node.id)!;
      rows.push({ type: 'node', key: node.id, node, status: s, lane: LANES[lane++ % LANES.length] });
      if (s === 'current') {
        currentIndex = rows.length - 1;
        rows.push({ type: 'card', key: `card:${node.id}`, node });
      }
    }
  }
  return { rows, currentIndex };
}

/** XP a node pays at least (spec 9.1), for "Start · +10 XP". */
export function baseXp(node: Pick<AcademyPathNode, 'kind'>): number {
  return { lesson: 10, cook: 25, test: 30, video: 5, practice: 5, basket: 0 }[node.kind] ?? 0;
}

/** The node Home's card and the path open: the current one, else null when the path is done or waits for tomorrow. */
export function currentNode(today: DayState, completions: readonly Pick<Completion, 'node_id'>[]): AcademyPathNode | null {
  const status = nodeStatuses(today, completions);
  for (const unit of PATH.units) for (const n of unit.nodes) if (status.get(n.id) === 'current') return n;
  return null;
}
