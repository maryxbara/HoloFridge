/**
 * A completion the outbox drops (a refusal no retry can fix) leaves pending
 * too, so the path never shows a node as done that the server never took.
 */

jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));

jest.mock('@/store/useAuthStore', () => ({ useAuthStore: { getState: () => ({ session: { access_token: 't', user: { id: 'user-a' } } }) } }));

import type { OutboxEntry, Sender } from '../outbox';
import { useAcademyStore } from '../useAcademyStore';

const complete = (nodeId: string, key = `academy:${nodeId}`): OutboxEntry => ({ kind: 'complete', key, body: { node_id: nodeId, date: '2026-11-14' }, tries: 0 });
const pendingOf = (nodeId: string) => ({ node_id: nodeId, day: 1, kind: 'task' as const, xp: 0, local_date: '2026-11-14' });
const refused = { ok: false as const, reason: 'invalid' as const, code: 'KEY_REUSED' };
const offline = { ok: false as const, reason: 'network' as const };

const seed = (outbox: OutboxEntry[], nodes: string[]) => {
  useAcademyStore.getState().reset();
  useAcademyStore.setState({ owner: 'user-a', outbox, pending: nodes.map(pendingOf) });
};
const pendingNodes = () => useAcademyStore.getState().pending.map((p) => p.node_id);

describe('flush and pending', () => {
  it('clears the pending entry of a completion refused for good (KEY_REUSED)', async () => {
    seed([complete('u1.d1.fill')], ['u1.d1.fill']);
    const sender: Sender = { answer: jest.fn(), complete: jest.fn().mockResolvedValue(refused) };
    await useAcademyStore.getState().flush(sender);
    expect(useAcademyStore.getState().outbox).toEqual([]);
    expect(pendingNodes()).toEqual([]);
  });

  it('keeps pending while the completion still waits to be sent', async () => {
    seed([complete('u1.d1.fill')], ['u1.d1.fill']);
    await useAcademyStore.getState().flush({ answer: jest.fn(), complete: jest.fn().mockResolvedValue(offline) });
    expect(useAcademyStore.getState().outbox.map((e) => e.key)).toEqual(['academy:u1.d1.fill']);
    expect(pendingNodes()).toEqual(['u1.d1.fill']);
  });

  it('clears only the refused node; a sent one and a refused answer leave the others alone', async () => {
    const answer: OutboxEntry = { kind: 'answer', key: 'academy-a-1', body: { node_id: 'u1.d2.sort', date: '2026-11-14', question_key: 'q', choice: 'a', first_try: true }, tries: 0 };
    seed([answer, complete('u1.d2.sort'), complete('u1.d3.plan')], ['u1.d2.sort', 'u1.d3.plan']);
    const sender: Sender = {
      answer: jest.fn().mockResolvedValue(refused),
      complete: jest.fn(async (b) => (b.node_id === 'u1.d3.plan' ? refused : { ok: true as const, data: {} })),
    };
    await useAcademyStore.getState().flush(sender);
    expect(useAcademyStore.getState().outbox).toEqual([]);
    expect(pendingNodes()).toEqual(['u1.d2.sort']);
  });
});
