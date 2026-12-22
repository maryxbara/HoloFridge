/**
 * First Week merge (spec 4.2, 25.2): fill → day 1, list → day 4, rescue →
 * day 5 finish by themselves once reached when First Week already did them,
 * checked by the server; Meet Holo opens the fridge; nothing runs without
 * the Academy, so First Week stays as it was.
 */

jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
jest.mock('../api', () => {
  const actual = jest.requireActual('../api');
  return { ...actual, fetchAccess: jest.fn(), fetchState: jest.fn(), fetchLesson: jest.fn(), postAnswer: jest.fn(), postComplete: jest.fn(), postGift: jest.fn() };
});
const mockUser = { id: 'user-a' };
jest.mock('@/store/useAuthStore', () => ({ useAuthStore: { getState: () => ({ session: { access_token: 't', user: { id: mockUser.id } } }) } }));
let mockSeen: string[] = [];
let mockItems: unknown[] = [];
let mockLists: { items?: unknown[] }[] = [];
const mockRescued = jest.fn(async () => 0 as number | null);
jest.mock('@/features/tour/useTourStore', () => ({ useTourStore: { getState: () => ({ userKey: mockUser.id, seenStepIds: mockSeen }) } }));
jest.mock('@/store/useInventoryStore', () => ({ useInventoryStore: { getState: () => ({ items: mockItems }) } }));
jest.mock('@/store/useShoppingListStore', () => ({ useShoppingListStore: { getState: () => ({ lists: mockLists }) } }));
jest.mock('@/rescue/outcomes', () => ({ fetchRescuedCount: (...a: unknown[]) => (mockRescued as any)(...a) }));
const mockOpenInventory = jest.fn();
jest.mock('@/widgets/links', () => ({ openInventory: (...a: unknown[]) => mockOpenInventory(...a) }));

import * as api from '../api';
import { autoNodes, looksDone, resetAutoTries, syncFirstWeekTasks, type TaskSignals } from '../firstWeek';
import { useAcademyStore } from '../useAcademyStore';
import { openNode } from '../navigate';
import { nodeById } from '../path';
import type { AcademyState, Completion } from '../lesson';

const m = api as jest.Mocked<typeof api>;

const done = (ids: string[]): Completion[] => ids.map((id) => ({ node_id: id, day: nodeById(id)!.day, kind: nodeById(id)!.kind, xp: 10, local_date: '2026-11-01' }));
const UPTO3 = ['u1.d1.fill', 'u1.d2.meet', 'u1.d2.sort', 'u1.d3.cook'];

function state(unlocked: number, completions: Completion[] = [], doneToday = false): AcademyState {
  return {
    progress: { days_completed: unlocked - 1, started_at: null, finished_at: null },
    today: { days_completed: unlocked - 1, unlocked_day: unlocked, current_day: unlocked, done_today: doneToday, next_opens_on: null, finished: false },
    completions,
    xp: 0,
    atlas: { learned: 0, total: 0, cards: [] },
    gift: null,
    gift_available: false,
    plan: 'free',
  };
}

const signals = (over: Partial<TaskSignals> = {}): TaskSignals => ({ seen: [], products: 0, listItems: 0, ...over });
const ok = (id: string, doneToday = true) => ({ ok: true as const, data: { node_id: id, xp: 25, correct: null, total: null, rescued_count: 0, already: false, today: { ...state(1).today, done_today: doneToday } } });

beforeEach(() => {
  jest.clearAllMocks();
  resetAutoTries();
  mockSeen = [];
  mockItems = [];
  mockLists = [];
  mockRescued.mockResolvedValue(0);
  useAcademyStore.getState().reset();
});

describe('autoNodes', () => {
  it('offers only the covered nodes the path has reached and not done', () => {
    expect(autoNodes(state(1), []).map((n) => n.id)).toEqual(['u1.d1.fill']);
    expect(autoNodes(state(2, done(['u1.d1.fill'])), [])).toEqual([]);
    expect(autoNodes(state(4, done(UPTO3)), []).map((n) => [n.id, n.task])).toEqual([['u1.d4.list', 'list']]);
    expect(autoNodes(state(5, done([...UPTO3, 'u1.d4.list'])), []).map((n) => n.id)).toEqual(['u1.d5.rescue']);
    expect(autoNodes(state(1), done(['u1.d1.fill']))).toEqual([]);
  });

  it('never offers Meet Holo, which opens the fridge instead', () => {
    expect(autoNodes(state(2, done(['u1.d1.fill'])), []).some((n) => n.id === 'u1.d2.meet')).toBe(false);
  });
});

describe('looksDone', () => {
  it('reads the First Week day ids: fill is day 1, rescue day 3, list day 4', () => {
    expect(looksDone('fill', signals({ seen: ['firstweek.day1'] }))).toBe(true);
    expect(looksDone('rescue', signals({ seen: ['firstweek.day3'] }))).toBe(true);
    expect(looksDone('list', signals({ seen: ['firstweek.day4'] }))).toBe(true);
    expect(looksDone('list', signals({ seen: ['firstweek.day1', 'firstweek.day3'] }))).toBe(false);
  });

  it('also sees five products, or one list item, on the device', () => {
    expect(looksDone('fill', signals({ products: 4 }))).toBe(false);
    expect(looksDone('fill', signals({ products: 5 }))).toBe(true);
    expect(looksDone('list', signals({ listItems: 1 }))).toBe(true);
    expect(looksDone('rescue', signals({ products: 9, listItems: 9 }))).toBe(false);
  });
});

describe('syncFirstWeekTasks', () => {
  it('asks the server with auto and the node key, and returns what it confirmed', async () => {
    const send = jest.fn(async () => ok('u1.d1.fill'));
    const out = await syncFirstWeekTasks(state(1), [], '2026-11-09', { signals: () => signals({ products: 5 }), rescued: mockRescued, send: send as any });
    expect(out).toEqual(['u1.d1.fill']);
    expect(send).toHaveBeenCalledWith({ node_id: 'u1.d1.fill', date: '2026-11-09', auto: true }, 'academy:u1.d1.fill');
  });

  it('sends nothing while the device sees nothing done', async () => {
    const send = jest.fn();
    expect(await syncFirstWeekTasks(state(1), [], '2026-11-09', { signals: () => signals(), rescued: mockRescued, send: send as any })).toEqual([]);
    expect(send).not.toHaveBeenCalled();
    expect(mockRescued).not.toHaveBeenCalled();
  });

  it('asks once a day after a refusal, and again the next day', async () => {
    const send = jest.fn(async () => ({ ok: false as const, reason: 'locked' as const, code: 'TASK_NOT_DONE' }));
    const deps = { signals: () => signals({ products: 5 }), rescued: mockRescued, send: send as any };
    expect(await syncFirstWeekTasks(state(1), [], '2026-11-09', deps)).toEqual([]);
    await syncFirstWeekTasks(state(1), [], '2026-11-09', deps);
    expect(send).toHaveBeenCalledTimes(1);
    await syncFirstWeekTasks(state(1), [], '2026-11-10', deps);
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('reads the rescue count only for the rescue node without a First Week hint', async () => {
    const send = jest.fn(async () => ok('u1.d5.rescue'));
    const s = state(5, done([...UPTO3, 'u1.d4.list']));
    mockRescued.mockResolvedValueOnce(0);
    expect(await syncFirstWeekTasks(s, [], '2026-11-09', { signals: () => signals(), rescued: mockRescued, send: send as any })).toEqual([]);
    expect(mockRescued).toHaveBeenCalledTimes(1);
    mockRescued.mockResolvedValueOnce(2);
    expect(await syncFirstWeekTasks(s, [], '2026-11-10', { signals: () => signals(), rescued: mockRescued, send: send as any })).toEqual(['u1.d5.rescue']);
    mockRescued.mockClear();
    resetAutoTries();
    await syncFirstWeekTasks(s, [], '2026-11-11', { signals: () => signals({ seen: ['firstweek.day3'] }), rescued: mockRescued, send: send as any });
    expect(mockRescued).not.toHaveBeenCalled();
  });

  it('treats a failed rescue read as not done', async () => {
    const send = jest.fn();
    mockRescued.mockRejectedValueOnce(new Error('offline'));
    const s = state(5, done([...UPTO3, 'u1.d4.list']));
    expect(await syncFirstWeekTasks(s, [], '2026-11-09', { signals: () => signals(), rescued: mockRescued, send: send as any })).toEqual([]);
    expect(send).not.toHaveBeenCalled();
  });
});

describe('the store', () => {
  it('completes a covered day on refresh, remembers it as already done, and re-reads the state', async () => {
    mockItems = [1, 2, 3, 4, 5];
    m.fetchLesson.mockResolvedValue({ ok: false, reason: 'network' });
    m.fetchState.mockResolvedValueOnce({ ok: true, data: state(1) }).mockResolvedValue({ ok: true, data: { ...state(1, done(['u1.d1.fill']), true) } });
    m.postComplete.mockResolvedValue(ok('u1.d1.fill') as any);
    await useAcademyStore.getState().refresh(new Date(2026, 10, 9, 10));
    expect(m.postComplete).toHaveBeenCalledWith({ node_id: 'u1.d1.fill', date: '2026-11-09', auto: true }, 'academy:u1.d1.fill');
    expect(useAcademyStore.getState().autoDone).toEqual(['u1.d1.fill']);
    expect(m.fetchState).toHaveBeenCalledTimes(2);
    expect(useAcademyStore.getState().outbox).toEqual([]);
  });

  it('sends a watched video with watched: true, and a replay under its own key', async () => {
    m.fetchLesson.mockResolvedValue({ ok: false, reason: 'network' });
    m.fetchState.mockResolvedValue({ ok: false, reason: 'network' });
    m.postComplete.mockResolvedValue(ok('u1.d7.video') as any);
    const node = { id: 'u1.d7.video', day: 7, kind: 'video' };
    await useAcademyStore.getState().complete(node, '2026-11-09', undefined, { watched: true });
    expect(m.postComplete).toHaveBeenLastCalledWith({ node_id: 'u1.d7.video', date: '2026-11-09', watched: true }, 'academy:u1.d7.video');
    await useAcademyStore.getState().complete(node, '2026-11-09', undefined, { watched: true, key: 'academy:u1.d7.video:watched' });
    expect(m.postComplete).toHaveBeenLastCalledWith({ node_id: 'u1.d7.video', date: '2026-11-09', watched: true }, 'academy:u1.d7.video:watched');
    await useAcademyStore.getState().complete({ ...node, id: 'u2.d11.video', day: 11 }, '2026-11-09');
    expect(m.postComplete).toHaveBeenLastCalledWith({ node_id: 'u2.d11.video', date: '2026-11-09' }, 'academy:u2.d11.video');
  });

  it('reads another account’s First Week ids as nothing', async () => {
    mockSeen = ['firstweek.day1'];
    m.fetchLesson.mockResolvedValue({ ok: false, reason: 'network' });
    m.fetchState.mockResolvedValue({ ok: true, data: state(1) });
    const tour = require('@/features/tour/useTourStore').useTourStore;
    const spy = jest.spyOn(tour, 'getState').mockReturnValue({ userKey: 'user-b', seenStepIds: mockSeen });
    await useAcademyStore.getState().refresh(new Date(2026, 10, 9, 10));
    expect(m.postComplete).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it('does nothing when the state cannot be read', async () => {
    mockItems = [1, 2, 3, 4, 5];
    m.fetchState.mockResolvedValue({ ok: false, reason: 'disabled', code: 'FEATURE_DISABLED' });
    await useAcademyStore.getState().refresh(new Date(2026, 10, 9, 10));
    expect(m.postComplete).not.toHaveBeenCalled();
  });
});

describe('openNode for First Week nodes', () => {
  const nav = () => ({ navigate: jest.fn(), popTo: jest.fn() });

  it('Fill, the list and the rescue open their brief first and complete nothing by themselves', () => {
    const n = nav();
    for (const id of ['u1.d1.fill', 'u1.d4.list', 'u1.d5.rescue']) {
      expect(openNode(n, nodeById(id)!, 'current')).toBe(true);
      expect(n.navigate).toHaveBeenLastCalledWith('AcademyTask', { nodeId: id });
    }
    expect(m.postComplete).not.toHaveBeenCalled();
  });

  it('Meet Holo opens the fridge and is done', async () => {
    const n = nav();
    m.postComplete.mockResolvedValue(ok('u1.d2.meet', false) as any);
    m.fetchState.mockResolvedValue({ ok: false, reason: 'network' });
    expect(openNode(n, nodeById('u1.d2.meet')!, 'current')).toBe(true);
    expect(mockOpenInventory).toHaveBeenCalledWith(n);
    await new Promise((r) => setImmediate(r));
    expect(m.postComplete).toHaveBeenCalledWith(expect.objectContaining({ node_id: 'u1.d2.meet' }), 'academy:u1.d2.meet');
  });

  it('opens nothing once done or locked', () => {
    const n = nav();
    expect(openNode(n, nodeById('u1.d2.meet')!, 'done')).toBe(false);
    expect(openNode(n, nodeById('u1.d1.fill')!, 'locked')).toBe(false);
    expect(mockOpenInventory).not.toHaveBeenCalled();
    expect(n.navigate).not.toHaveBeenCalled();
  });
});
