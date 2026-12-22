/**
 * Academy analytics on the device (spec 17, decision 16): opened once a day
 * per account, node_started from the path, rows in user_events, never an
 * error into a screen.
 */
jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
const mockInsert = jest.fn(async (_row: unknown) => ({ error: null as unknown }));
jest.mock('@/services/supabase', () => ({ supabase: { from: (t: string) => ({ insert: (row: unknown) => mockInsert({ table: t, ...(row as object) }) }) } }));
let mockUid: string | null = 'user-a';
jest.mock('@/store/useAuthStore', () => ({ useAuthStore: { getState: () => ({ session: mockUid ? { access_token: 't', user: { id: mockUid } } : null }) } }));
jest.mock('@/widgets/links', () => ({ openInventory: jest.fn() }));

import { resetOpened, trackAcademy, trackOpened } from '../analytics';
import { openNode } from '../navigate';
import { nodeById } from '../path';

beforeEach(() => {
  mockInsert.mockClear();
  mockUid = 'user-a';
  resetOpened();
});

const rows = () => mockInsert.mock.calls.map(([r]) => r as Record<string, unknown>);

describe('trackAcademy', () => {
  it('writes a user_events row with the type and metadata', () => {
    trackAcademy('academy_premium_locked_tap', { track: 'kitchen', level: 'hard' });
    expect(rows()).toEqual([expect.objectContaining({ table: 'user_events', user_id: 'user-a', event_type: 'academy_premium_locked_tap', metadata: { track: 'kitchen', level: 'hard' } })]);
  });

  it('writes nothing signed out, and swallows a failed write', async () => {
    mockUid = null;
    trackAcademy('academy_opened');
    expect(mockInsert).not.toHaveBeenCalled();

    mockUid = 'user-a';
    mockInsert.mockRejectedValueOnce(new Error('offline'));
    expect(() => trackAcademy('academy_opened')).not.toThrow();
    await new Promise((r) => setImmediate(r));
  });
});

describe('trackOpened', () => {
  it('counts once per account and local day', () => {
    trackOpened(new Date(2026, 10, 9, 9));
    trackOpened(new Date(2026, 10, 9, 21));
    expect(rows().map((r) => r.event_type)).toEqual(['academy_opened']);
    mockUid = 'user-b';
    trackOpened(new Date(2026, 10, 9, 21));
    mockUid = 'user-a';
    trackOpened(new Date(2026, 10, 10, 8));
    expect(rows().map((r) => r.user_id)).toEqual(['user-a', 'user-b', 'user-a']);
  });
});

describe('academy_node_started', () => {
  it('is written when a node opens, not for a replay or a locked node', () => {
    const nav = { navigate: jest.fn() };
    openNode(nav, nodeById('u1.d2.sort')!, 'current');
    expect(rows()).toEqual([expect.objectContaining({ event_type: 'academy_node_started', metadata: { node_id: 'u1.d2.sort', kind: 'lesson', day: 2 } })]);
    openNode(nav, nodeById('u1.d7.video')!, 'done');
    openNode(nav, nodeById('u1.d3.cook')!, 'locked');
    expect(rows()).toHaveLength(1);
  });

  it('never sends academy_answer', () => {
    const src = require('fs').readFileSync(require('path').join(__dirname, '../analytics.ts'), 'utf8') as string;
    expect(src).not.toMatch(/'academy_answer'/);
  });
});
