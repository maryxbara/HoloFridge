/**
 * Coach Line banner: nothing for the messages already there at launch (they
 * stay page bubbles); a later trainer message shows once for 4 s, is marked
 * handled so its page bubble does not repeat it, and a tap opens the chat.
 * Never over the chat or the Coach space, never with coach_line off.
 */

import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { Text } from 'react-native';

let mockLine = true;
let mockRoute = 'Main';
const mockNavigate = jest.fn();

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (k: string, o?: Record<string, unknown>) => (o && Object.keys(o).length ? `${k}${JSON.stringify(o)}` : k) }),
}));
jest.mock('@/hooks/useTheme', () => ({
  useTheme: () => ({ colors: { scheme: 'dark', text: '#fff', textSecondary: '#ccc', deepTurquoise: '#32C0B5', cardBorder: '#222', background: '#000' } }),
}));
jest.mock('@/hooks/useReduceMotion', () => ({ useReduceMotion: () => true }));
jest.mock('@/hooks/useKeyboardVisible', () => ({ useKeyboardVisible: () => false }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 47, bottom: 0, left: 0, right: 0 }) }));
jest.mock('expo-blur', () => ({ BlurView: () => null }));
jest.mock('@/services/featureFlags', () => ({ isFeatureEnabled: (k: string) => k === 'coach_line' && mockLine }));
jest.mock('@/navigation/navigationRef', () => ({
  navigationRef: { isReady: () => true, getCurrentRoute: () => ({ name: mockRoute }), navigate: (...a: unknown[]) => mockNavigate(...a) },
}));
jest.mock('@/services/trainerApi', () => ({ fetchTrainerThread: jest.fn(async () => null) }));
jest.mock('@/utils/storage', () => ({ zustandStorage: { getItem: () => null, setItem: () => undefined, removeItem: () => undefined } }));

import { TrainerBanner, BANNER_MS, pickBannerMessage } from '../TrainerBanner';
import { useTrainerBubbleStore } from '@/store/useTrainerBubbleStore';
import type { ThreadMessage, ThreadState } from '@/services/trainerApi';

const msg = (id: string, extra: Partial<ThreadMessage> = {}) =>
  ({
    id, btMessageId: `bt-${id}`, sender: 'trainer', kind: 'text', cardType: null, body: { text: `hello ${id}` },
    replyToBtId: null, clientAction: null, delivery: 'sent', createdAt: '2026-11-14T10:00:00Z', readAt: null, ...extra,
  }) as ThreadMessage;
const thread = (messages: ThreadMessage[]): ThreadState =>
  ({ link: { trainerName: 'Mariia' }, threadId: 't', btThreadId: 'b', unreadCount: 0, messages }) as unknown as ThreadState;

let tree: TestRenderer.ReactTestRenderer;
const setThread = (t: ThreadState) => act(() => { useTrainerBubbleStore.setState({ thread: t }); });
const lines = () => tree.root.findAllByType(Text).filter((n) => n.props.testID === 'trainer-banner-line').map((n) => n.props.children);

beforeEach(() => {
  jest.useFakeTimers();
  mockLine = true;
  mockRoute = 'Main';
  mockNavigate.mockReset();
  useTrainerBubbleStore.setState({ thread: null, handled: [] });
  act(() => { tree = TestRenderer.create(<TrainerBanner />); });
});
afterEach(() => {
  act(() => tree.unmount());
  jest.useRealTimers();
});

describe('pickBannerMessage', () => {
  it('takes the newest unhandled trainer message after the baseline', () => {
    const t = thread([msg('a'), msg('b'), msg('c', { sender: 'client' }), msg('d', { readAt: 'x' })]);
    expect(pickBannerMessage(t, [], new Set(['bt-a']))?.id).toBe('b');
    expect(pickBannerMessage(t, ['bt-b'], new Set(['bt-a']))).toBeNull();
    expect(pickBannerMessage({ ...t, link: null } as ThreadState, [], new Set())).toBeNull();
  });
});

describe('TrainerBanner', () => {
  it('shows nothing for what was there at launch', () => {
    setThread(thread([msg('a')]));
    expect(lines()).toEqual([]);
    expect(useTrainerBubbleStore.getState().handled).toEqual([]);
  });

  it('shows a new message once, marks it handled, and closes after 4 s', () => {
    setThread(thread([msg('a')]));
    setThread(thread([msg('a'), msg('b')]));
    expect(lines()).toEqual(['hello b']);
    expect(useTrainerBubbleStore.getState().handled).toEqual(['bt-b']);
    act(() => { jest.advanceTimersByTime(BANNER_MS + 500); });
    expect(lines()).toEqual([]);
    setThread(thread([msg('a'), msg('b')]));
    expect(lines()).toEqual([]);
  });

  it('opens the chat on tap', () => {
    setThread(thread([]));
    setThread(thread([msg('b')]));
    const open = tree.root.findAll((n) => n.props.testID === 'trainer-banner-open' && typeof n.props.onPress === 'function')[0]!;
    act(() => open.props.onPress());
    expect(mockNavigate).toHaveBeenCalledWith('TrainerThread');
  });

  it('stays away from the chat and the Coach space', () => {
    setThread(thread([]));
    mockRoute = 'TrainerThread';
    setThread(thread([msg('b')]));
    mockRoute = 'CoachSpace';
    setThread(thread([msg('b'), msg('c')]));
    expect(lines()).toEqual([]);
    expect(useTrainerBubbleStore.getState().handled).toEqual([]);
  });

  it('does nothing with coach_line off', () => {
    mockLine = false;
    setThread(thread([]));
    setThread(thread([msg('b')]));
    expect(lines()).toEqual([]);
    expect(useTrainerBubbleStore.getState().handled).toEqual([]);
  });
});
