/**
 * Holo Academy store (spec 14): the server state, today's and tomorrow's
 * lessons cached on the device, and the outbox of answers and completions
 * made without a network. XP, Atlas cards and the day count always come
 * from the server; the app only echoes a completion until the server answers.
 */

import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { zustandStorage } from '@/utils/storage';
import { useAuthStore } from '@/store/useAuthStore';
import { lessonNodes } from './path';
import { fetchAccess, fetchLesson, fetchState, postGift, postTesterNextDay, type AcademyResult } from './api';
import { addDays, isCorrect, localDate, type AcademyState, type Choice, type Completion, type CompleteResult, type LessonPayload, type Question } from './lesson';
import { defaultSender, enqueue, flush as flushQueue, newKey, type OutboxEntry, type Sender } from './outbox';
import { setFeatureGift } from '@/features/subscription/plans';
import { syncFirstWeekTasks, type TaskSignals } from './firstWeek';

export const lessonKey = (nodeId: string, date: string) => `${nodeId}|${date}`;

const lang = (): string => {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { useLanguageStore } = require('@/store/useLanguageStore') as typeof import('@/store/useLanguageStore');
    return useLanguageStore.getState().language || 'en';
  } catch {
    return 'en';
  }
};

interface Attempt {
  correct: boolean;
  tries: number;
}

export interface CompleteOpts {
  auto?: true;
  /** A milestone video played to the end. */
  watched?: true;
  /** Overrides the one-per-node key, for a replay that may still pay. */
  key?: string;
}

interface AcademyStoreState {
  /** The account this data belongs to; another sign-in starts clean. */
  owner: string | null;
  access: { academy: boolean; gift: boolean } | null;
  state: AcademyState | null;
  /** `${nodeId}|${date}` → lesson; only today's and tomorrow's are kept. */
  lessons: Record<string, LessonPayload>;
  /** `${nodeId}|${date}` → question key → attempts, so a reopened lesson resumes. */
  attempts: Record<string, Record<string, Attempt>>;
  /** Completions sent but not confirmed yet; shown as done. */
  pending: Completion[];
  outbox: OutboxEntry[];
  flushing: boolean;
  /** Nodes First Week had already covered ("Already done."). */
  autoDone: string[];

  loadAccess: () => Promise<boolean>;
  refresh: (now?: Date) => Promise<void>;
  lesson: (nodeId: string, date?: string) => Promise<LessonPayload | null>;
  answer: (nodeId: string, date: string, q: Question, choice: Choice) => { correct: boolean; firstTry: boolean };
  /** `auto`: a guided task the server checks itself before it pays. */
  complete: (node: { id: string; day: number; kind: string }, date: string, rescueKeys?: string[], opts?: CompleteOpts) => Promise<CompleteResult | null>;
  flush: (sender?: Sender) => Promise<void>;
  claimGift: (featureKey: string) => Promise<AcademyResult<{ feature_key: string; expires_at: string }>>;
  /** Tester time travel; the server refuses anyone else. */
  testerNextDay: () => Promise<boolean>;
  reset: () => void;
}

let running: Promise<void> | null = null;

/** Drops another account's state, outbox included, before anything is read or sent. */
function ownedBy(get: () => AcademyStoreState, set: (p: Partial<AcademyStoreState>) => void): boolean {
  const uid = useAuthStore.getState().session?.user?.id ?? null;
  if (!uid) return false;
  if (get().owner !== uid) set({ ...initial, owner: uid });
  return true;
}

const initial = { owner: null, access: null, state: null, lessons: {}, attempts: {}, pending: [], outbox: [], flushing: false, autoDone: [] as string[] };

/** What the device knows of First Week's tasks; required late so the store loads without them. */
function taskSignals(): TaskSignals {
  /* eslint-disable @typescript-eslint/no-var-requires */
  const { useTourStore } = require('@/features/tour/useTourStore') as typeof import('@/features/tour/useTourStore');
  const { useInventoryStore } = require('@/store/useInventoryStore') as typeof import('@/store/useInventoryStore');
  const { useShoppingListStore } = require('@/store/useShoppingListStore') as typeof import('@/store/useShoppingListStore');
  /* eslint-enable @typescript-eslint/no-var-requires */
  const uid = useAuthStore.getState().session?.user?.id ?? null;
  const tour = useTourStore.getState();
  return {
    seen: uid && tour.userKey === uid ? tour.seenStepIds : [],
    products: useInventoryStore.getState().items?.length ?? 0,
    listItems: (useShoppingListStore.getState().lists ?? []).reduce((n, l) => n + (l.items?.length ?? 0), 0),
  };
}

async function rescuedEver(): Promise<number | null> {
  const uid = useAuthStore.getState().session?.user?.id;
  if (!uid) return null;
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { fetchRescuedCount } = require('@/rescue/outcomes') as typeof import('@/rescue/outcomes');
  return fetchRescuedCount(uid, '1970-01-01T00:00:00Z');
}

export const useAcademyStore = create<AcademyStoreState>()(
  persist(
    (set, get) => ({
      ...initial,

      loadAccess: async () => {
        if (!ownedBy(get, set)) return false;
        // 27 Nov 2026 (Mariia: "I don't see the Academy with the Challenge"): at app resume the
        // first call can leave with a stale token (401) and the Academy stayed hidden for 30 min.
        // Retry a few times; each try reads the current token.
        for (let i = 0; i < 3; i++) {
          if (i) await new Promise((r) => setTimeout(r, 2000 * i));
          const res = await fetchAccess();
          if (res.ok) {
            set({ access: res.data });
            return true;
          }
          if (res.reason === 'disabled') return false;
        }
        return false;
      },

      refresh: async (now = new Date()) => {
        if (!ownedBy(get, set)) return;
        await get().flush();
        const today = localDate(now);
        const tomorrow = addDays(today, 1);
        const res = await fetchState(today);
        if (!res.ok) return;
        const done = new Set(res.data.completions.map((c) => c.node_id));
        // The server takes a day within one of today; an older echo will never be confirmed.
        set((s) => ({ state: res.data, pending: s.pending.filter((p) => !done.has(p.node_id) && p.local_date >= addDays(today, -1)) }));

        const keep = new Set<string>();
        const day = res.data.today.current_day;
        const wanted: [string, string][] = [];
        for (const d of [day, day + 1]) {
          for (const id of lessonNodes(d)) {
            if (!done.has(id)) wanted.push([id, today]);
            wanted.push([id, tomorrow]);
          }
        }
        for (const [id, date] of wanted) {
          keep.add(lessonKey(id, date));
          if (!get().lessons[lessonKey(id, date)]) await get().lesson(id, date);
        }
        set((s) => ({
          lessons: Object.fromEntries(Object.entries(s.lessons).filter(([k]) => keep.has(k) || k.endsWith(`|${today}`) || k.endsWith(`|${tomorrow}`))),
          attempts: Object.fromEntries(Object.entries(s.attempts).filter(([k]) => k.endsWith(`|${today}`) || k.endsWith(`|${tomorrow}`))),
        }));

        const auto = await syncFirstWeekTasks(res.data, get().pending, today, { signals: taskSignals, rescued: rescuedEver }).catch(() => []);
        if (auto.length) {
          set((s) => ({ autoDone: [...new Set([...s.autoDone, ...auto])] }));
          await get().refresh(now);
        }
      },

      lesson: async (nodeId, date = localDate()) => {
        const k = lessonKey(nodeId, date);
        const cached = get().lessons[k];
        const l = lang();
        if (cached && (cached.lang ?? l) === l) return cached;
        const res = await fetchLesson(nodeId, date, l);
        if (!res.ok) return cached ?? null;
        const data = { ...res.data, lang: l };
        set((s) => ({ lessons: { ...s.lessons, [k]: data } }));
        return data;
      },

      answer: (nodeId, date, q, choice) => {
        ownedBy(get, set);
        const k = lessonKey(nodeId, date);
        const prev = get().attempts[k]?.[q.key];
        const firstTry = !prev;
        const correct = isCorrect(q, choice);
        set((s) => ({
          attempts: { ...s.attempts, [k]: { ...(s.attempts[k] ?? {}), [q.key]: { correct: correct || Boolean(prev?.correct), tries: (prev?.tries ?? 0) + 1 } } },
          outbox: enqueue(s.outbox, { kind: 'answer', key: newKey('academy-a'), body: { node_id: nodeId, date, question_key: q.key, choice, first_try: firstTry }, tries: 0 }),
        }));
        void get().flush();
        return { correct, firstTry };
      },

      complete: async (node, date, rescueKeys, opts = {}) => {
        ownedBy(get, set);
        const key = opts.key ?? `academy:${node.id}`;
        const body = {
          node_id: node.id,
          date,
          ...(rescueKeys?.length ? { rescue_keys: rescueKeys } : {}),
          ...(opts.auto ? { auto: true as const } : {}),
          ...(opts.watched ? { watched: true as const } : {}),
        };
        set((s) => ({
          outbox: enqueue(s.outbox, { kind: 'complete', key, body, tries: 0 }),
          pending: s.pending.some((p) => p.node_id === node.id) ? s.pending : [...s.pending, { node_id: node.id, day: node.day, kind: node.kind, xp: 0, local_date: date }],
        }));
        let result: CompleteResult | null = null;
        await get().flush({
          ...defaultSender,
          complete: async (b, k) => {
            const res = await defaultSender.complete(b, k);
            if (res.ok && b.node_id === node.id) result = res.data as CompleteResult;
            return res;
          },
        });
        const queued = get().outbox.some((e) => e.key === key);
        // A refusal left the outbox: the node is not done, so the path must not show it as done.
        if (!result && !queued) set((s) => ({ pending: s.pending.filter((p) => p.node_id !== node.id) }));
        if (result || !queued) await get().refresh();
        return result;
      },

      flush: (sender = defaultSender) => {
        // One send at a time; a flush asked for meanwhile runs right after, with what was added.
        running = (running ?? Promise.resolve()).then(async () => {
          if (!ownedBy(get, set) || !get().outbox.length) return;
          set({ flushing: true });
          try {
            const snapshot = get().outbox;
            const sentKeys = new Set(snapshot.map((e) => e.key));
            const { queue, sent } = await flushQueue(snapshot, sender);
            const kept = new Set([...queue, ...sent.map((x) => x.entry)].map((e) => e.key));
            const dropped = new Set(snapshot.flatMap((e) => (e.kind === 'complete' && !kept.has(e.key) ? [e.body.node_id] : [])));
            set((s) => {
              const outbox = [...queue, ...s.outbox.filter((e) => !sentKeys.has(e.key))];
              const waiting = new Set(outbox.flatMap((e) => (e.kind === 'complete' ? [e.body.node_id] : [])));
              // A dropped completion did not happen: its node leaves pending unless another completion still waits.
              return { outbox, pending: s.pending.filter((p) => !dropped.has(p.node_id) || waiting.has(p.node_id)) };
            });
          } finally {
            set({ flushing: false });
          }
        });
        const mine = running;
        return mine.finally(() => {
          if (running === mine) running = null;
        });
      },

      claimGift: async (featureKey) => {
        const res = await postGift(featureKey, newKey('academy-gift'));
        if (res.ok) {
          // The Premium week puts the account on Premium: read the plan again so every screen opens now.
          // Required here, not at the top: the subscription store reads the auth store as it loads.
          const { useSubscriptionStore } = require('@/store/useSubscriptionStore') as typeof import('@/store/useSubscriptionStore');
          await Promise.all([get().refresh(), useSubscriptionStore.getState().fetchSubscription()]);
        }
        return res;
      },

      testerNextDay: async () => {
        if (!ownedBy(get, set)) return false;
        await get().flush();
        const res = await postTesterNextDay(localDate(), newKey('academy-tester'));
        if (res.ok) await get().refresh();
        return res.ok;
      },

      reset: () => set({ ...initial }),
    }),
    {
      name: 'holo-academy',
      storage: zustandStorage,
      partialize: (s) => ({ owner: s.owner, access: s.access, state: s.state, lessons: s.lessons, attempts: s.attempts, pending: s.pending, outbox: s.outbox, autoDone: s.autoDone }),
    },
  ),
);

useAcademyStore.subscribe((s) => setFeatureGift(s.state?.gift ?? null));
setFeatureGift(useAcademyStore.getState().state?.gift ?? null);
