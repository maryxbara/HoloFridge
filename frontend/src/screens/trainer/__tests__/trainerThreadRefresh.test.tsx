/**
 * The trainer thread refreshes while it is open: once on focus, every 15 s while
 * the app is in the foreground, on pull-to-refresh, and never in the background.
 * Reply from an opened message quotes it above the composer and sends with it.
 */
import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { AppState, FlatList, TextInput } from 'react-native';

const mockFetch = jest.fn();
const mockSend = jest.fn();
let mockParams: Record<string, unknown> = {};
const mockSetParams = jest.fn();
jest.mock('@/services/trainerApi', () => ({
  fetchTrainerThread: (...a: unknown[]) => mockFetch(...a),
  markTrainerThreadRead: jest.fn(() => Promise.resolve()),
  sendTrainerMessage: (...a: unknown[]) => mockSend(...a),
}));

let mockBlur: (() => void) | undefined;
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn(), setParams: mockSetParams }),
  useRoute: () => ({ params: mockParams }),
  useFocusEffect: (cb: () => (() => void) | void) => require('react').useEffect(() => {
    const cleanup = cb();
    mockBlur = typeof cleanup === 'function' ? cleanup : undefined;
    return cleanup;
  }, []),
}));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
jest.mock('@/hooks/useTheme', () => ({
  useTheme: () => ({
    colors: { scheme: 'dark', text: '#fff', textSecondary: '#eee', textTertiary: '#888', mintTeal: '#40E0D0', card: '#111', cardBorder: '#222', surface: '#121212', background: '#0A0A0A' },
  }),
}));
jest.mock('@/hooks/useReduceMotion', () => ({ useReduceMotion: () => true }));
jest.mock('@/components/ui/ScreenBackground', () => {
  const { View } = require('react-native');
  return { ScreenBackground: ({ children }: { children: React.ReactNode }) => <View>{children}</View> };
});
jest.mock('react-native-safe-area-context', () => {
  const { View } = require('react-native');
  return { SafeAreaView: ({ children }: { children: React.ReactNode }) => <View>{children}</View> };
});
jest.mock('@expo/vector-icons', () => {
  const { Text } = require('react-native');
  return { Ionicons: ({ name }: { name: string }) => <Text>{name}</Text> };
});
jest.mock('@/components/trainer/thread/TrainerThreadCard', () => ({ TrainerThreadCard: () => null }));
jest.mock('@/components/trainer/thread/TrainerLineCard', () => ({ TrainerLineCard: () => null }));
jest.mock('@/services/featureFlags', () => ({ isFeatureEnabled: () => false }));
jest.mock('@/components/trainer/thread/TrainerCardPreviewModal', () => ({ TrainerCardPreviewModal: () => null }));
jest.mock('@/store/useHoloPromptStore', () => ({ holoAlert: jest.fn() }));

import { TrainerThreadScreen, THREAD_POLL_MS } from '../TrainerThreadScreen';

const thread = {
  link: { trainerCode: 'ANNA', trainerName: 'Anna', scopesGranted: [], linkedAt: '2026-11-10T10:00:00Z' },
  threadId: 't1', btThreadId: 'b1', unreadCount: 0, messages: [],
};

let appStateListener: ((s: string) => void) | undefined;

beforeEach(() => {
  jest.useFakeTimers();
  mockFetch.mockReset();
  mockFetch.mockResolvedValue(thread);
  mockSend.mockReset().mockResolvedValue({ ok: true });
  mockSetParams.mockReset().mockImplementation((p: Record<string, unknown>) => { mockParams = { ...mockParams, ...p }; });
  mockParams = {};
  Object.defineProperty(AppState, 'currentState', { value: 'active', configurable: true });
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_e, cb) => {
    appStateListener = cb as (s: string) => void;
    return { remove: jest.fn() } as unknown as ReturnType<typeof AppState.addEventListener>;
  });
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

const flush = async () => { await act(async () => { await Promise.resolve(); }); };

it('fetches on focus and every 15 s while active', async () => {
  await act(async () => { TestRenderer.create(<TrainerThreadScreen />); });
  expect(mockFetch).toHaveBeenCalledTimes(1);
  await act(async () => { jest.advanceTimersByTime(THREAD_POLL_MS); });
  await flush();
  expect(mockFetch).toHaveBeenCalledTimes(2);
  await act(async () => { jest.advanceTimersByTime(THREAD_POLL_MS); });
  expect(mockFetch).toHaveBeenCalledTimes(3);
});

it('stops polling in the background and refetches on return', async () => {
  await act(async () => { TestRenderer.create(<TrainerThreadScreen />); });
  act(() => { appStateListener?.('background'); });
  await act(async () => { jest.advanceTimersByTime(THREAD_POLL_MS * 3); });
  expect(mockFetch).toHaveBeenCalledTimes(1);
  await act(async () => { appStateListener?.('active'); });
  expect(mockFetch).toHaveBeenCalledTimes(2);
  await act(async () => { jest.advanceTimersByTime(THREAD_POLL_MS); });
  expect(mockFetch).toHaveBeenCalledTimes(3);
});

it('stops polling when the screen loses focus', async () => {
  await act(async () => { TestRenderer.create(<TrainerThreadScreen />); });
  act(() => { mockBlur?.(); });
  await act(async () => { jest.advanceTimersByTime(THREAD_POLL_MS * 3); });
  expect(mockFetch).toHaveBeenCalledTimes(1);
});

it('refetches on pull-to-refresh', async () => {
  let r!: TestRenderer.ReactTestRenderer;
  await act(async () => { r = TestRenderer.create(<TrainerThreadScreen />); });
  const list = r.root.findByType(FlatList);
  expect(typeof list.props.onRefresh).toBe('function');
  await act(async () => { await list.props.onRefresh(); });
  expect(mockFetch).toHaveBeenCalledTimes(2);
});

it('quotes the message being replied to and sends the reply with it', async () => {
  const card = {
    id: 'm9', btMessageId: 'bt9', sender: 'trainer', kind: 'card', cardType: 'meal_plan', body: { title: 'Lean week' },
    replyToBtId: null, clientAction: null, delivery: 'sent', createdAt: '2026-11-10T10:00:00Z', readAt: null,
  };
  mockFetch.mockResolvedValue({ ...thread, messages: [card] });
  mockParams = { replyTo: 'bt9' };
  let r!: TestRenderer.ReactTestRenderer;
  await act(async () => { r = TestRenderer.create(<TrainerThreadScreen />); });
  expect(r.root.findAll((n) => n.props.testID === 'trainer-thread-quote').length).toBeGreaterThan(0);
  expect(mockSetParams).toHaveBeenCalledWith({ replyTo: undefined });

  await act(async () => { r.root.findByType(TextInput).props.onChangeText('Sounds good'); });
  const send = r.root.findAll((n) => n.props.accessibilityLabel === 'trainer.thread.send' && typeof n.props.onPress === 'function')[0]!;
  await act(async () => { await send.props.onPress(); });
  expect(mockSend).toHaveBeenCalledWith('Sounds good', 'bt9');
  expect(r.root.findAll((n) => n.props.testID === 'trainer-thread-quote')).toHaveLength(0);
});
