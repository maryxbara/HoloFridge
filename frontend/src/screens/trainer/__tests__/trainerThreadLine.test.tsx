/**
 * Coach Line chat (coach_line on): one time per group of messages, the day on
 * the first group, the status only under my last message, the avatar ring and
 * the Sharing icon in the header, and a send button only while there is text.
 * With coach_line off the thread keeps its current look.
 */
import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { AppState, Text, TextInput } from 'react-native';

const mockFetch = jest.fn();
const mockNavigate = jest.fn();
let mockLine = true;
jest.mock('@/services/trainerApi', () => ({
  fetchTrainerThread: (...a: unknown[]) => mockFetch(...a),
  markTrainerThreadRead: jest.fn(() => Promise.resolve()),
  sendTrainerMessage: jest.fn(() => Promise.resolve({ ok: true })),
}));
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: mockNavigate, goBack: jest.fn(), setParams: jest.fn() }),
  useRoute: () => ({ params: {} }),
  useFocusEffect: (cb: () => (() => void) | void) => require('react').useEffect(() => cb(), []),
}));
jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (k: string, o?: Record<string, unknown>) => (o && Object.keys(o).length ? `${k}${JSON.stringify(o)}` : k),
    i18n: { language: 'en' },
  }),
}));
jest.mock('@/hooks/useTheme', () => ({
  useTheme: () => ({
    colors: { scheme: 'dark', text: '#fff', textSecondary: '#eee', textTertiary: '#888', deepTurquoise: '#32C0B5', cardBorder: '#222', background: '#0A0A0A' },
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
  const { Text: T } = require('react-native');
  return { Ionicons: ({ name }: { name: string }) => <T>{`icon:${name}`}</T> };
});
jest.mock('@/components/trainer/thread/TrainerThreadCard', () => ({ TrainerThreadCard: () => null }));
jest.mock('@/components/trainer/thread/TrainerLineCard', () => {
  const { Text: T } = require('react-native');
  return { TrainerLineCard: ({ message }: { message: { id: string } }) => <T>{`line-card:${message.id}`}</T> };
});
jest.mock('@/components/trainer/thread/TrainerCardPreviewModal', () => ({ TrainerCardPreviewModal: () => null }));
jest.mock('@/store/useHoloPromptStore', () => ({ holoAlert: jest.fn() }));
jest.mock('@/services/featureFlags', () => ({ isFeatureEnabled: (k: string) => k === 'coach_line' && mockLine }));

import { TrainerThreadScreen } from '../TrainerThreadScreen';

const at = (h: number, m: number) => {
  const d = new Date();
  d.setHours(h, m, 0, 0);
  return d.toISOString();
};
const msg = (id: string, sender: 'trainer' | 'client', createdAt: string, extra: Record<string, unknown> = {}) => ({
  id, btMessageId: `bt-${id}`, sender, kind: 'text', cardType: null, body: { text: `text ${id}` },
  replyToBtId: null, clientAction: null, delivery: 'sent', createdAt, readAt: null, ...extra,
});

const thread = (messages: unknown[]) => ({
  link: { trainerCode: 'ANNA', trainerName: 'Anna Petrova', scopesGranted: [], linkedAt: '2026-11-10T10:00:00Z' },
  threadId: 't1', btThreadId: 'b1', unreadCount: 0, messages,
});

const mounted: TestRenderer.ReactTestRenderer[] = [];
async function render(messages: unknown[]) {
  mockFetch.mockResolvedValue(thread(messages));
  let r!: TestRenderer.ReactTestRenderer;
  await act(async () => { r = TestRenderer.create(<TrainerThreadScreen />); });
  await act(async () => {});
  mounted.push(r);
  return r;
}
const texts = (r: TestRenderer.ReactTestRenderer) =>
  r.root.findAllByType(Text).map((n) => [n.props.children].flat().join(''));

beforeEach(() => {
  mockLine = true;
  mockFetch.mockReset();
  mockNavigate.mockReset();
  Object.defineProperty(AppState, 'currentState', { value: 'background', configurable: true });
  jest.spyOn(AppState, 'addEventListener').mockImplementation(() => ({ remove: jest.fn() }) as unknown as ReturnType<typeof AppState.addEventListener>);
});
afterEach(() => {
  act(() => { mounted.splice(0).forEach((r) => r.unmount()); });
  jest.restoreAllMocks();
});

describe('Coach Line chat', () => {
  it('shows one time per group, with the day on the first group only', async () => {
    const r = await render([
      msg('a', 'trainer', at(14, 49)),
      msg('b', 'trainer', at(14, 50)),
      msg('c', 'client', at(14, 52)),
      msg('d', 'client', at(15, 10)),
    ]);
    const labels = texts(r).filter((s) => /\d\d:\d\d/.test(s));
    expect(labels).toHaveLength(3);
    expect(labels[0]).toMatch(/^TRAINER\.THREAD\.TODAY · 14:49$/);
    expect(labels[1]).toBe('14:52');
    expect(labels[2]).toBe('15:10');
  });

  it('puts "Seen" under my last message only, and keeps failed ones with Retry', async () => {
    const r = await render([
      msg('a', 'client', at(10, 0), { readAt: at(10, 1) }),
      msg('b', 'client', at(10, 30), { delivery: 'failed' }),
      msg('c', 'trainer', at(11, 0)),
      msg('d', 'client', at(11, 30), { readAt: at(11, 31) }),
    ]);
    const statuses = r.root.findAllByType(Text).filter((n) => n.props.testID === 'trainer-thread-status').map((n) => n.props.children);
    expect(statuses).toEqual(['trainer.thread.failed', 'trainer.thread.seen']);
    expect(texts(r)).toContain('trainer.thread.retry');
  });

  it('has the avatar ring, a muted subtitle and the Sharing icon button', async () => {
    const r = await render([msg('a', 'trainer', at(9, 0))]);
    expect(r.root.findAllByProps({ testID: 'trainer-thread-avatar' }).length).toBeGreaterThan(0);
    expect(texts(r)).toContain('AP');
    const sharing = r.root.findByProps({ testID: 'trainer-thread-sharing' });
    expect(sharing.props.accessibilityLabel).toBe('trainer.thread.sharing_a11y');
    act(() => sharing.props.onPress());
    expect(mockNavigate).toHaveBeenCalledWith('TrainerSharing');
  });

  it('draws trainer cards as the compact card', async () => {
    const r = await render([msg('k', 'trainer', at(9, 0), { kind: 'card', cardType: 'recipe', body: { title: 'Bowl' } })]);
    expect(texts(r)).toContain('line-card:k');
  });

  it('shows the send button only while the field has text', async () => {
    const r = await render([]);
    expect(r.root.findAllByProps({ testID: 'trainer-thread-send' })).toHaveLength(0);
    const input = r.root.findByType(TextInput);
    expect(input.props.placeholder).toBe('trainer.thread.placeholder_name{"name":"Anna Petrova"}');
    act(() => input.props.onChangeText('Hi'));
    expect(r.root.findAllByProps({ testID: 'trainer-thread-send' }).length).toBeGreaterThan(0);
    act(() => input.props.onChangeText('  '));
    expect(r.root.findAllByProps({ testID: 'trainer-thread-send' })).toHaveLength(0);
  });

  it('draws Retry and the loading spinner muted, not turquoise', async () => {
    const r = await render([msg('a', 'client', at(10, 0), { delivery: 'failed' })]);
    const retry = r.root.findAllByType(Text).find((n) => n.props.testID === 'trainer-thread-retry')!;
    expect(retry.props.style.color).toBe('#eee');
    mockFetch.mockReset().mockReturnValue(new Promise(() => undefined));
    let loading!: TestRenderer.ReactTestRenderer;
    await act(async () => { loading = TestRenderer.create(<TrainerThreadScreen />); });
    mounted.push(loading);
    expect(loading.root.findByProps({ testID: 'trainer-thread-loading' }).props.color).toBe('#eee');
  });

  it('keeps the turquoise spinner with coach_line off', async () => {
    mockLine = false;
    mockFetch.mockReset().mockReturnValue(new Promise(() => undefined));
    let loading!: TestRenderer.ReactTestRenderer;
    await act(async () => { loading = TestRenderer.create(<TrainerThreadScreen />); });
    mounted.push(loading);
    expect(loading.root.findByProps({ testID: 'trainer-thread-loading' }).props.color).toBe('#32C0B5');
  });

  it('keeps the current thread with coach_line off', async () => {
    mockLine = false;
    const r = await render([msg('a', 'trainer', at(9, 0))]);
    expect(r.root.findAllByProps({ testID: 'trainer-thread-avatar' })).toHaveLength(0);
    expect(r.root.findAllByProps({ testID: 'trainer-thread-sharing' })).toHaveLength(0);
    expect(texts(r)).toContain('trainer.thread.sharing');
  });
});
