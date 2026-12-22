/**
 * The LEGRAM bubble on a page: waits a second, shows once, goes away when it
 * is opened or closed, never shows with the keyboard up, off-focus or after
 * unlink, and keeps the orb's glow still under Reduce Motion.
 */
import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

let mockFocused = true;
let mockKeyboard = false;
const mockFetch = jest.fn();
const mockRing: boolean[] = [];
const mockSheet: Array<{ visible: boolean; message: { btMessageId: string } | null }> = [];

jest.mock('@react-navigation/native', () => ({ useIsFocused: () => mockFocused }));
jest.mock('@/hooks/useKeyboardVisible', () => ({ useKeyboardVisible: () => mockKeyboard }));
jest.mock('@/hooks/useReduceMotion', () => ({ useReduceMotion: () => true }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (k: string, o?: Record<string, unknown>) => (o?.name ? `${k}:${o.name}` : k), i18n: { language: 'en' } }),
}));
jest.mock('@/hooks/useTheme', () => ({
  useTheme: () => ({ colors: { scheme: 'dark', text: '#fff', textTertiary: '#888', mintTeal: '#40E0D0', deepTurquoise: '#32C0B5', luxuryBlack: '#000' } }),
}));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('@/utils/storage', () => ({ zustandStorage: { getItem: () => null, setItem: () => undefined, removeItem: () => undefined } }));
jest.mock('@/services/trainerApi', () => ({ fetchTrainerThread: (...a: unknown[]) => mockFetch(...a) }));
jest.mock('@/store/useInventoryStore', () => ({
  useInventoryStore: (sel: (s: { items: Array<{ name: string }> }) => unknown) => sel({ items: [] }),
}));
jest.mock('@/components/academy/RingGlow', () => {
  const { View } = require('react-native');
  return {
    RingGlow: ({ reduceMotion, children }: { reduceMotion: boolean; children: React.ReactNode }) => {
      mockRing.push(reduceMotion);
      return <View>{children}</View>;
    },
  };
});
jest.mock('@/components/holo/GlowBubble', () => {
  const { Pressable } = require('react-native');
  return {
    GlowBubble: ({ onPress, testID, children }: { onPress: () => void; testID?: string; children: React.ReactNode }) => (
      <Pressable onPress={onPress} testID={testID}>{children}</Pressable>
    ),
  };
});
jest.mock('@/components/holo/HoloBubbleKit', () => {
  const { Text, View } = require('react-native');
  return {
    BubbleBackdrop: () => null,
    Trail: () => null,
    FlyIn: ({ children }: { children: React.ReactNode }) => <>{children}</>,
    BubbleFrame: ({ eyebrow, text, action }: { eyebrow: string; text: string; action: React.ReactNode }) => (
      <View>
        <Text testID="bubble-kicker">{eyebrow}</Text>
        <Text testID="bubble-line">{text}</Text>
        {action}
      </View>
    ),
    bubbleKitStyles: {},
  };
});
jest.mock('@/components/trainer/thread/TrainerCardPreviewModal', () => ({
  TrainerCardPreviewModal: (p: { visible: boolean; message: { btMessageId: string } | null }) => {
    mockSheet.push({ visible: p.visible, message: p.message });
    return null;
  },
}));

import { TrainerBubbleHost } from '../TrainerBubbleHost';
import { useTrainerBubbleStore } from '@/store/useTrainerBubbleStore';
import { BUBBLE_DELAY_MS } from '../trainerBubbleRules';

const note = (id: string) => ({
  id,
  btMessageId: id,
  sender: 'trainer' as const,
  kind: 'card' as const,
  cardType: 'workout_note',
  body: { note: 'Easy walk tonight' },
  replyToBtId: null,
  clientAction: null,
  delivery: 'sent' as const,
  createdAt: '2026-11-10T10:00:00Z',
  readAt: null,
});

const thread = (ids: string[], linked = true) => ({
  link: linked ? { trainerCode: 'ANNA', trainerName: 'Anna', scopesGranted: [], linkedAt: '2026-11-01T10:00:00Z' } : null,
  threadId: 't1',
  btThreadId: 'b1',
  unreadCount: ids.length,
  messages: ids.map(note),
});

const has = (r: TestRenderer.ReactTestRenderer, testID: string) => r.root.findAll((n) => n.props.testID === testID).length > 0;

const mounted: TestRenderer.ReactTestRenderer[] = [];
const mount = (place: 'home' | 'shopping' = 'home') => {
  let r!: TestRenderer.ReactTestRenderer;
  act(() => {
    r = TestRenderer.create(<TrainerBubbleHost page={{ place }} />);
  });
  mounted.push(r);
  return r;
};

const wait = (ms = BUBBLE_DELAY_MS) => act(() => {
  jest.advanceTimersByTime(ms);
});

beforeEach(() => {
  jest.useFakeTimers();
  mockFocused = true;
  mockKeyboard = false;
  mockRing.length = 0;
  mockSheet.length = 0;
  mockFetch.mockReset().mockResolvedValue(null);
  useTrainerBubbleStore.setState({ thread: thread(['a']) as never, fetchedAt: Date.now(), handled: [] });
});

afterEach(() => {
  act(() => mounted.splice(0).forEach((r) => r.unmount()));
  jest.useRealTimers();
});

it('waits a second after the page opens, then shows the bubble with the LEGRAM kicker and the trainer’s name', () => {
  const r = mount();
  expect(has(r, 'trainer-bubble')).toBe(false);
  wait(BUBBLE_DELAY_MS - 1);
  expect(has(r, 'trainer-bubble')).toBe(false);
  wait(1);
  expect(has(r, 'trainer-bubble')).toBe(true);
  expect(r.root.findByProps({ testID: 'bubble-kicker' }).props.children).toBe('trainer.bubble.kicker');
  expect(r.root.findByProps({ testID: 'bubble-line' }).props.children).toBe('trainer.bubble.message:Anna');
});

it('shows a message once: it is handled as soon as it shows and does not come back on the next visit', () => {
  const r = mount();
  wait();
  expect(useTrainerBubbleStore.getState().handled).toEqual(['a']);
  act(() => mounted.splice(0).forEach((m) => m.unmount()));
  const again = mount();
  wait();
  expect(has(again, 'trainer-bubble')).toBe(false);
});

it('is gone once closed', () => {
  const r = mount();
  wait();
  act(() => r.root.findByProps({ testID: 'trainer-bubble-backdrop' }).props.onPress());
  expect(has(r, 'trainer-bubble')).toBe(false);
});

it('opens the message sheet on tap and disappears', () => {
  const r = mount();
  wait();
  act(() => r.root.findByProps({ testID: 'trainer-bubble-action' }).props.onPress());
  expect(has(r, 'trainer-bubble')).toBe(false);
  expect(mockSheet[mockSheet.length - 1]).toEqual({ visible: true, message: expect.objectContaining({ btMessageId: 'a' }) });
});

it('does not put a second bubble over the open message sheet', () => {
  useTrainerBubbleStore.setState({ thread: thread(['a', 'b']) as never });
  const r = mount();
  wait();
  act(() => r.root.findByProps({ testID: 'trainer-bubble-action' }).props.onPress());
  wait();
  expect(has(r, 'trainer-bubble')).toBe(false);
  expect(useTrainerBubbleStore.getState().handled).toEqual(['b']);
});

it('does not show while the keyboard is up, and hides when it comes up', () => {
  mockKeyboard = true;
  const r = mount();
  wait();
  expect(has(r, 'trainer-bubble')).toBe(false);
  expect(useTrainerBubbleStore.getState().handled).toEqual([]);

  mockKeyboard = false;
  act(() => r.update(<TrainerBubbleHost page={{ place: 'home' }} />));
  expect(has(r, 'trainer-bubble')).toBe(true);
  mockKeyboard = true;
  act(() => r.update(<TrainerBubbleHost page={{ place: 'home' }} />));
  expect(has(r, 'trainer-bubble')).toBe(false);
});

it('does not show on a page that is covered (not focused), such as under Academy', () => {
  mockFocused = false;
  const r = mount();
  wait();
  expect(has(r, 'trainer-bubble')).toBe(false);
  expect(mockFetch).not.toHaveBeenCalled();
});

it('shows nothing after unlink', () => {
  useTrainerBubbleStore.setState({ thread: thread(['a'], false) as never });
  const r = mount();
  wait();
  expect(has(r, 'trainer-bubble')).toBe(false);
  act(() => mounted.splice(0).forEach((m) => m.unmount()));

  useTrainerBubbleStore.setState({ thread: thread(['b']) as never, handled: [] });
  const linked = mount();
  wait();
  expect(has(linked, 'trainer-bubble')).toBe(true);
  act(() => useTrainerBubbleStore.getState().clearThread());
  expect(has(linked, 'trainer-bubble')).toBe(false);
});

it('only shows on the page the message belongs to', () => {
  const r = mount('shopping');
  wait();
  expect(has(r, 'trainer-bubble')).toBe(false);
});

it('keeps the orb glow still under Reduce Motion', () => {
  mount();
  wait();
  expect(mockRing.length).toBeGreaterThan(0);
  expect(mockRing.every((v) => v === true)).toBe(true);
});
