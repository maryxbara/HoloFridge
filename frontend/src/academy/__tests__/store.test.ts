/**
 * Academy store and outbox (spec 14, 22): lessons cached for today and
 * tomorrow, answers graded locally and sent later, a completion made offline
 * replayed once with the same key, and refusals no retry can fix dropped.
 */

jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));

jest.mock('../api', () => {
  const actual = jest.requireActual('../api');
  return { ...actual, fetchAccess: jest.fn(), fetchState: jest.fn(), fetchLesson: jest.fn(), postAnswer: jest.fn(), postComplete: jest.fn(), postGift: jest.fn() };
});

jest.mock('@/store/useAuthStore', () => ({ useAuthStore: { getState: () => ({ session: { access_token: 't', user: { id: mockUser.id } } }) } }));
const mockUser = { id: 'user-a' };

import * as api from '../api';
import { enqueue, flush, MAX_TRIES, type OutboxEntry, type Sender } from '../outbox';
import { useAcademyStore } from '../useAcademyStore';
import { lessonNodes } from '../path';
import { isCorrect, type AcademyState, type Question } from '../lesson';

const m = api as jest.Mocked<typeof api>;

const L1: Question = { template: 'L1', key: 'L1:milk', product_key: 'milk', options: ['fridge', 'counter'], answer: 'fridge', note_key: null, from: 'common', source: { key: 'academy.source.fsis', ref: 'fk:1' } };

function state(day: number, completions: AcademyState['completions'] = []): AcademyState {
  return {
    progress: { days_completed: day - 1, started_at: null, finished_at: null },
    today: { days_completed: day - 1, unlocked_day: day, current_day: day, done_today: false, next_opens_on: null, finished: false },
    completions,
    xp: 0,
    atlas: { learned: 0, total: 300, cards: [] },
    gift: null,
    gift_available: false,
    plan: 'free',
  };
}

const ok = <T>(data: T) => ({ ok: true as const, data });
const offline = { ok: false as const, reason: 'network' as const };

beforeEach(() => {
  jest.clearAllMocks();
  mockUser.id = 'user-a';
  useAcademyStore.getState().reset();
  m.fetchLesson.mockImplementation(async (nodeId, date) => ok({ lesson: { node_id: nodeId, date, questions: [L1] }, names: { milk: 'Milk' } }));
});

describe('outbox', () => {
  const entry = (key: string, kind: 'answer' | 'complete' = 'answer'): OutboxEntry =>
    kind === 'answer'
      ? { kind, key, body: { node_id: 'n', date: '2026-11-09', question_key: 'q', choice: 'a', first_try: true }, tries: 0 }
      : { kind, key, body: { node_id: 'n', date: '2026-11-09' }, tries: 0 };

  it('keeps one entry per key', () => {
    expect(enqueue(enqueue([], entry('k-000001')), entry('k-000001'))).toHaveLength(1);
  });

  it('sends in order and stops at the first network failure, counting the try', async () => {
    const sender: Sender = { answer: jest.fn().mockResolvedValueOnce(ok({})).mockResolvedValueOnce(offline), complete: jest.fn() };
    const res = await flush([entry('k-000001'), entry('k-000002'), entry('k-000003', 'complete')], sender);
    expect(res.sent.map((s) => s.entry.key)).toEqual(['k-000001']);
    expect(res.queue.map((e) => [e.key, e.tries])).toEqual([['k-000002', 1], ['k-000003', 0]]);
    expect(sender.complete).not.toHaveBeenCalled();
  });

  it('drops a refusal no retry can fix, and an entry that kept failing', async () => {
    const sender: Sender = { answer: jest.fn().mockResolvedValue({ ok: false, reason: 'invalid', code: 'KEY_REUSED' }), complete: jest.fn().mockResolvedValue({ ok: false, reason: 'server' }) };
    expect((await flush([entry('k-000001')], sender)).queue).toEqual([]);
    expect((await flush([{ ...entry('k-000002', 'complete'), tries: MAX_TRIES - 1 }], sender)).queue).toEqual([]);
  });
});

describe('useAcademyStore', () => {
  it('caches the lessons of today and tomorrow and drops older ones', async () => {
    useAcademyStore.setState({ lessons: { 'u1.d2.sort|2026-11-01': { lesson: { node_id: 'u1.d2.sort', date: '2026-11-01', questions: [] }, names: {} } } });
    m.fetchState.mockResolvedValue(ok(state(2)));
    await useAcademyStore.getState().refresh(new Date(2026, 10, 9, 10));
    const keys = Object.keys(useAcademyStore.getState().lessons).sort();
    const expected = [...lessonNodes(2), ...lessonNodes(3)].flatMap((id) => [`${id}|2026-11-09`, `${id}|2026-11-10`]).sort();
    expect(keys).toEqual(expected);
    expect(m.fetchState).toHaveBeenCalledWith('2026-11-09');
    await useAcademyStore.getState().refresh(new Date(2026, 10, 9, 11));
    expect(m.fetchLesson).toHaveBeenCalledTimes(expected.length);
  });

  it('grades offline, marks only the first attempt as first try, and sends the answers later', async () => {
    m.postAnswer.mockResolvedValue(offline);
    const s = useAcademyStore.getState();
    expect(s.answer('u1.d2.sort', '2026-11-09', L1, 'counter')).toEqual({ correct: false, firstTry: true });
    expect(useAcademyStore.getState().answer('u1.d2.sort', '2026-11-09', L1, 'fridge')).toEqual({ correct: true, firstTry: false });
    await useAcademyStore.getState().flush();
    expect(useAcademyStore.getState().outbox.map((e) => e.kind)).toEqual(['answer', 'answer']);

    m.postAnswer.mockResolvedValue(ok({ correct: true, answer: 'fridge', new_card: null }));
    await useAcademyStore.getState().flush();
    expect(useAcademyStore.getState().outbox).toEqual([]);
    const bodies = m.postAnswer.mock.calls.slice(-2).map(([b]) => b.first_try);
    expect(bodies).toEqual([true, false]);
  });

  it('replays an offline completion once, with the node key, after its answers', async () => {
    m.postAnswer.mockResolvedValue(offline);
    m.postComplete.mockResolvedValue(offline);
    useAcademyStore.getState().answer('u1.d2.sort', '2026-11-09', L1, 'fridge');
    expect(await useAcademyStore.getState().complete({ id: 'u1.d2.sort', day: 2, kind: 'lesson' }, '2026-11-09')).toBeNull();
    expect(useAcademyStore.getState().pending.map((p) => p.node_id)).toEqual(['u1.d2.sort']);
    expect(m.postComplete).not.toHaveBeenCalled();

    const order: string[] = [];
    m.postAnswer.mockImplementation(async () => (order.push('answer'), ok({ correct: true, answer: 'fridge', new_card: null })));
    m.postComplete.mockImplementation(async (_b, key) => (order.push(`complete:${key}`), ok({ node_id: 'u1.d2.sort', xp: 12, correct: 1, total: 1, rescued_count: 0, today: state(2).today, already: false })));
    m.fetchState.mockResolvedValue(ok(state(2, [{ node_id: 'u1.d2.sort', day: 2, kind: 'lesson', xp: 12, local_date: '2026-11-09' }])));
    await useAcademyStore.getState().flush();
    await useAcademyStore.getState().flush();
    expect(order).toEqual(['answer', 'complete:academy:u1.d2.sort']);
    expect(useAcademyStore.getState().outbox).toEqual([]);

    await useAcademyStore.getState().refresh(new Date(2026, 10, 9, 12));
    expect(useAcademyStore.getState().pending).toEqual([]);
  });

  it('a refused completion does not stay as done on the path', async () => {
    m.postComplete.mockResolvedValue({ ok: false, reason: 'locked', code: 'TASK_NOT_DONE' });
    m.fetchState.mockResolvedValue(ok(state(5)));
    expect(await useAcademyStore.getState().complete({ id: 'u1.d5.rescue', day: 5, kind: 'cook' }, '2026-11-09', undefined, { auto: true })).toBeNull();
    expect(useAcademyStore.getState().outbox).toEqual([]);
    expect(useAcademyStore.getState().pending).toEqual([]);
  });

  it('forgets an echo the server can no longer confirm', async () => {
    useAcademyStore.setState({ pending: [{ node_id: 'u1.d1.fill', day: 1, kind: 'cook', xp: 0, local_date: '2026-11-01' }] });
    m.fetchState.mockResolvedValue(ok(state(1)));
    await useAcademyStore.getState().refresh(new Date(2026, 10, 9, 10));
    expect(useAcademyStore.getState().pending).toEqual([]);
  });

  it('never sends one account’s outbox under another sign-in', async () => {
    m.postAnswer.mockResolvedValue(offline);
    useAcademyStore.getState().answer('u1.d2.sort', '2026-11-09', L1, 'fridge');
    await useAcademyStore.getState().flush();
    expect(useAcademyStore.getState().outbox).toHaveLength(1);
    mockUser.id = 'user-b';
    m.postAnswer.mockClear();
    await useAcademyStore.getState().flush();
    expect(m.postAnswer).not.toHaveBeenCalled();
    expect(useAcademyStore.getState()).toMatchObject({ owner: 'user-b', outbox: [], lessons: {}, attempts: {} });
  });

  describe('back online', () => {
    const done = ok({ node_id: 'u1.d2.sort', xp: 12, correct: 1, total: 1, rescued_count: 0, today: state(2).today, already: false });
    const answered = ok({ correct: true, answer: 'fridge', new_card: null });

    async function offlineLesson() {
      m.postAnswer.mockResolvedValue(offline);
      m.postComplete.mockResolvedValue(offline);
      useAcademyStore.getState().answer('u1.d2.sort', '2026-11-09', L1, 'fridge');
      await useAcademyStore.getState().complete({ id: 'u1.d2.sort', day: 2, kind: 'lesson' }, '2026-11-09');
      m.postAnswer.mockClear();
      m.postComplete.mockClear();
      m.fetchState.mockResolvedValue(ok(state(2)));
    }

    it('three flushes at once (reconnect, focus, a new answer) send each entry once', async () => {
      await offlineLesson();
      m.postAnswer.mockResolvedValue(answered);
      m.postComplete.mockResolvedValue(done);
      const s = useAcademyStore.getState();
      await Promise.all([s.flush(), s.flush(), s.flush()]);
      expect(m.postAnswer).toHaveBeenCalledTimes(1);
      expect(m.postComplete).toHaveBeenCalledTimes(1);
      expect(useAcademyStore.getState()).toMatchObject({ outbox: [], flushing: false });
    });

    it('a reply lost on the way back is retried with the same key, so the server replays it', async () => {
      await offlineLesson();
      m.postAnswer.mockResolvedValue(answered);
      m.postComplete.mockResolvedValueOnce(offline).mockResolvedValueOnce(done);
      await useAcademyStore.getState().flush();
      expect(useAcademyStore.getState().outbox.map((e) => [e.kind, e.tries])).toEqual([['complete', 1]]);
      await useAcademyStore.getState().flush();
      expect(m.postComplete.mock.calls.map(([, key]) => key)).toEqual(['academy:u1.d2.sort', 'academy:u1.d2.sort']);
      expect(m.postAnswer).toHaveBeenCalledTimes(1);
      expect(useAcademyStore.getState().outbox).toEqual([]);
    });

    it('an outbox restored after the app restarts is sent once', async () => {
      await offlineLesson();
      const saved = useAcademyStore.getState().outbox;
      useAcademyStore.setState({ outbox: [], flushing: false });
      useAcademyStore.setState({ outbox: saved });
      m.postAnswer.mockResolvedValue(answered);
      m.postComplete.mockResolvedValue(done);
      const s = useAcademyStore.getState();
      await Promise.all([s.flush(), s.flush()]);
      await s.flush();
      expect(m.postAnswer).toHaveBeenCalledTimes(1);
      expect(m.postComplete).toHaveBeenCalledTimes(1);
      expect(useAcademyStore.getState().outbox).toEqual([]);
    });
  });

  it('grades L7 by the whole order', () => {
    const q: Question = { template: 'L7', key: 'L7:s', set_id: 's', dish_key: 'd', steps: ['b', 'a'], answer: ['a', 'b'], why_key: 'w', source: { key: 'academy.source.technique', ref: 'kitchen_technique' } };
    expect(isCorrect(q, ['a', 'b'])).toBe(true);
    expect(isCorrect(q, ['b', 'a'])).toBe(false);
    expect(isCorrect(q, 'a')).toBe(false);
  });
});
