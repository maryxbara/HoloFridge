/**
 * The running Academy guide (board T2–T3): which task, how far, and the toast
 * of the last step. The coach overlay reads the real stores and reports
 * progress here; reaching the goal completes the node with `auto`, so the
 * server checks the task itself before it pays. Not persisted: a guide that
 * is cut off ends, and First Week's sync still completes the task later.
 */

import { create } from 'zustand';
import { GUIDES, type GuideTask } from './guide';
import { localDate, type CompleteResult } from './lesson';
import { useAcademyStore } from './useAcademyStore';

export interface GuideNode {
  id: string;
  day: number;
  kind: string;
}

export interface GuideToast {
  name: string;
  n: number;
}

export interface ActiveGuide {
  node: GuideNode;
  task: GuideTask;
  date: string;
  startedAt: string;
  done: number;
  /** Ids of what was there at the last step, so the next new one is named. */
  seen: string[];
  /** Rescues recorded since the start. */
  rescued: number;
  toast: GuideToast | null;
}

export type GuideFinish = { status: 'done'; result: CompleteResult } | { status: 'offline' } | { status: 'refused' };

interface GuideState {
  active: ActiveGuide | null;
  finishing: boolean;
  start: (node: GuideNode, task: GuideTask, done: number, seen: string[], date?: string) => void;
  step: (done: number, seen: string[], name: string | null) => void;
  rescue: (name: string) => void;
  skip: () => void;
  finish: () => Promise<GuideFinish | null>;
  /** Asks the server whether the task is already done (nothing left to tap on the page); done opens Done. */
  check: () => Promise<GuideFinish | null>;
}

export const useAcademyGuide = create<GuideState>()((set, get) => ({
  active: null,
  finishing: false,

  start: (node, task, done, seen, date = localDate()) =>
    set({ active: { node, task, date, startedAt: new Date().toISOString(), done: Math.min(done, GUIDES[task].total), seen, rescued: 0, toast: null }, finishing: false }),

  step: (done, seen, name) => {
    const a = get().active;
    if (!a) return;
    const n = Math.min(done, GUIDES[a.task].total);
    if (n <= a.done) return set({ active: { ...a, seen } });
    set({ active: { ...a, done: n, seen, toast: name ? { name, n } : a.toast } });
  },

  rescue: (name) => {
    const a = get().active;
    if (!a || a.task !== 'rescue') return;
    const rescued = a.rescued + 1;
    const n = Math.min(rescued, GUIDES.rescue.total);
    set({ active: { ...a, rescued, done: Math.max(a.done, n), toast: { name, n } } });
  },

  skip: () => set({ active: null, finishing: false }),

  finish: async () => {
    const a = get().active;
    if (!a || get().finishing || a.done < GUIDES[a.task].total) return null;
    set({ finishing: true });
    const result = await useAcademyStore.getState().complete(a.node, a.date, undefined, { auto: true }).catch(() => null);
    if (result) {
      set({ active: null, finishing: false });
      return { status: 'done', result };
    }
    const queued = useAcademyStore.getState().outbox.some((e) => e.kind === 'complete' && e.body.node_id === a.node.id);
    if (queued) {
      set({ active: null, finishing: false });
      return { status: 'offline' };
    }
    const confirmed = confirmedDone(a);
    if (confirmed) {
      set({ active: null, finishing: false });
      return { status: 'done', result: confirmed };
    }
    // The server did not see it yet (TASK_NOT_DONE): the guide stays on its last step.
    set({ active: { ...a, done: GUIDES[a.task].total - 1, toast: null }, finishing: false });
    return { status: 'refused' };
  },

  check: async () => {
    const a = get().active;
    if (!a || get().finishing) return null;
    set({ finishing: true });
    await useAcademyStore.getState().refresh().catch(() => undefined);
    const confirmed = get().active === a ? confirmedDone(a) : null;
    if (confirmed) {
      set({ active: null, finishing: false });
      return { status: 'done', result: confirmed };
    }
    set({ finishing: false });
    return null;
  },
}));

/** The node as the server's last state has it, when it is already completed (the First Week sync can finish it). */
function confirmedDone(a: ActiveGuide): CompleteResult | null {
  const state = useAcademyStore.getState().state;
  const row = state?.completions.find((c) => c.node_id === a.node.id);
  if (!state || !row) return null;
  return { node_id: row.node_id, xp: row.xp, correct: null, total: null, rescued_count: 0, today: state.today, already: true };
}
