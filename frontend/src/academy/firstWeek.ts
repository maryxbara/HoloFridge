/**
 * First Week merge (spec 4.2, 25.2): with the Academy open, days 1–7 of the
 * path are First Week. A Unit 1 node whose First Week task is already done —
 * fill → day 1, list → day 4, rescue → day 5 — completes by itself once the
 * path reaches it, "Already done.", with its XP once. The server checks the
 * task again (`auto`), so a hint here never pays XP on its own. "Meet Holo"
 * is the day 2 node that opens the fridge; "Grow" has no node.
 */

import { dayDoneId, FILL_TARGET } from '@/firstweek/quest';
import { postComplete } from './api';
import type { AcademyState, Completion } from './lesson';
import { PATH_NODES } from './path';

export type AutoTask = 'fill' | 'list' | 'rescue';

/** The First Week day that already covers each Academy task. */
export const FIRST_WEEK_DAY: Record<AutoTask, number> = { fill: 1, rescue: 3, list: 4 };

const AUTO = new Set<string>(Object.keys(FIRST_WEEK_DAY));

export interface TaskSignals {
  /** The account's one-time ids, where First Week saves `firstweek.day<N>`. */
  seen: readonly string[];
  products: number;
  listItems: number;
}

/** Unit 1 nodes open today, not done, whose task is covered by First Week. */
export function autoNodes(state: AcademyState, pending: readonly Completion[]): { id: string; day: number; kind: string; task: AutoTask }[] {
  const done = new Set([...state.completions, ...pending].map((c) => c.node_id));
  return PATH_NODES.filter((n) => n.task && AUTO.has(n.task) && n.day <= state.today.unlocked_day && !done.has(n.id)).map((n) => ({
    id: n.id,
    day: n.day,
    kind: n.kind,
    task: n.task as AutoTask,
  }));
}

/** Whether the device already sees the task done; a rescue may still need the server's count. */
export function looksDone(task: AutoTask, signals: TaskSignals): boolean {
  if (signals.seen.includes(dayDoneId(FIRST_WEEK_DAY[task]))) return true;
  if (task === 'fill') return signals.products >= FILL_TARGET;
  if (task === 'list') return signals.listItems > 0;
  return false;
}

/** Tried once per node and day while the hint holds, so a refused node is not asked again on every refresh. */
const tried = new Set<string>();

export function resetAutoTries(): void {
  tried.clear();
}

export interface SyncDeps {
  signals: () => TaskSignals;
  /** Rescues kept on this account, read only when the hint above is not enough. */
  rescued: () => Promise<number | null>;
  send?: typeof postComplete;
}

/** Completes the covered nodes the server confirms; returns their ids. */
export async function syncFirstWeekTasks(state: AcademyState, pending: readonly Completion[], date: string, deps: SyncDeps): Promise<string[]> {
  const send = deps.send ?? postComplete;
  const completed: string[] = [];
  const signals = deps.signals();
  for (const node of autoNodes(state, pending).sort((a, b) => a.day - b.day)) {
    const k = `${node.id}|${date}`;
    if (tried.has(k)) continue;
    let hint = looksDone(node.task, signals);
    if (!hint && node.task === 'rescue') hint = ((await deps.rescued().catch(() => null)) ?? 0) > 0;
    if (!hint) continue;
    tried.add(k);
    const res = await send({ node_id: node.id, date, auto: true }, `academy:${node.id}`);
    if (!res.ok) break;
    completed.push(node.id);
    // The next covered day opens tomorrow; one node a day, as the path itself.
    if (res.data.today?.done_today) break;
  }
  return completed;
}
