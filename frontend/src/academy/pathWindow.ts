/**
 * What the Pearl path shows (16 Nov, Mariia, mockup A): the last done day, the
 * day in focus (today's lesson, or tomorrow's once today is done), the three
 * after it, and the gift at the end. Pure, from the server's day state plus
 * completions the app sent but the server has not confirmed yet.
 */

import type { AcademyPathNode, AcademyPathUnit } from './content/schema';
import type { Completion, DayState } from './lesson';
import { PATH } from './path';
import { nodeStatuses, type NodeStatus } from './pathView';

export interface PathSlot {
  node: AcademyPathNode;
  status: NodeStatus;
}

export interface UnitProgress {
  unit: AcademyPathUnit;
  /** 1-based, as "Unit 1". */
  n: number;
  done: number;
  total: number;
}

export interface PathWindow {
  prev: PathSlot | null;
  /** Today's lesson; else the next day to open; else (all done) the last node. */
  focus: PathSlot | null;
  next: PathSlot[];
  /** The unit of the focus node. */
  unit: UnitProgress | null;
  /** Every node in order, with its state (the chapter list and the ring use it). */
  all: PathSlot[];
  /** Every day of the 21 is done. */
  finished: boolean;
}

export const NEXT_SHOWN = 3;

export function unitProgress(unit: AcademyPathUnit, status: Map<string, NodeStatus>): UnitProgress {
  return {
    unit,
    n: PATH.units.indexOf(unit) + 1,
    done: unit.nodes.filter((x) => status.get(x.id) === 'done').length,
    total: unit.nodes.length,
  };
}

export function pathWindow(today: DayState, completions: readonly Pick<Completion, 'node_id'>[]): PathWindow {
  const status = nodeStatuses(today, completions);
  const all: PathSlot[] = PATH.units.flatMap((u) => u.nodes.map((node) => ({ node, status: status.get(node.id)! })));
  // The server's word ends the 21 days, even before every completion has arrived.
  let at = today.finished ? -1 : all.findIndex((s) => s.status === 'current');
  // Today is done (or only the optional unit test is left open): the next day not done.
  if (at < 0 && !today.finished) at = all.findIndex((s) => s.status !== 'done' && s.node.kind !== 'test');
  const finished = at < 0;
  if (finished) at = all.length - 1;
  const focus = all[at] ?? null;
  let prev: PathSlot | null = null;
  for (let i = at - 1; i >= 0; i--) {
    if (all[i].status === 'done') {
      prev = all[i];
      break;
    }
  }
  const next = finished ? [] : all.slice(at + 1, at + 1 + NEXT_SHOWN);
  const unitOf = focus ? PATH.units.find((u) => u.nodes.includes(focus.node)) : undefined;
  return { prev, focus, next, unit: unitOf ? unitProgress(unitOf, status) : null, all, finished };
}

/** XP from the completions, the confirmed ones and those still on the way. */
export function totalXp(completions: readonly Pick<Completion, 'xp'>[]): number {
  return completions.reduce((sum, c) => sum + (c.xp ?? 0), 0);
}
