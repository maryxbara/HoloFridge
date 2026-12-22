/**
 * Chef's gift (15): Free and Standard open the whole of Premium for 7 days,
 * once (the Premium week), with what it includes listed; Premium gets the
 * Game-mode line and no offer; a claimed gift says until when it is open, and a
 * single-feature gift claimed before the Premium week keeps its own line.
 */

import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
const mockNav = { navigate: jest.fn(), goBack: jest.fn(), replace: jest.fn() };
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => mockNav,
  useRoute: () => ({ params: {} }),
  useIsFocused: () => true,
  createNavigationContainerRef: () => ({ isReady: () => false }),
}));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (k: string, o?: Record<string, unknown>) => (o && Object.keys(o).length ? `${k}${JSON.stringify(o)}` : k), i18n: { language: 'en' } }),
}));
jest.mock('@/i18n', () => ({ __esModule: true, default: { t: (k: string) => k, language: 'en' } }));
jest.mock('@/services/supabase', () => ({ supabase: { auth: { onAuthStateChange: jest.fn() } } }));
jest.mock('@/hooks/useTheme', () => ({
  useTheme: () => ({ colors: { text: '#fff', textSecondary: '#eee', textTertiary: '#888', deepTurquoise: '#32C0B5', warning: '#F5C156', card: '#111', cardBorder: '#222' } }),
}));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('expo-image', () => ({ Image: () => null }));
jest.mock('expo-haptics', () => ({ notificationAsync: jest.fn(async () => undefined), NotificationFeedbackType: { Success: 'success' } }));
jest.mock('@/components/ui/ScreenBackground', () => ({ ScreenBackground: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('@/components/ui/Button', () => {
  const { Text, TouchableOpacity } = require('react-native');
  return { Button: ({ title, onPress }: { title: string; onPress: () => void }) => <TouchableOpacity onPress={onPress} testID={`button-${title}`}><Text>{title}</Text></TouchableOpacity> };
});
let mockPlan = 'free';
let mockOwnPlan: string | null = null;
jest.mock('@/store/useSubscriptionStore', () => ({ useSubscriptionStore: (sel: (s: unknown) => unknown) => sel({ planId: mockPlan, ownPlanId: mockOwnPlan ?? mockPlan }) }));

import { useAcademyStore } from '@/academy/useAcademyStore';
import { AcademyGiftScreen } from '../AcademyGiftScreen';

let tree: TestRenderer.ReactTestRenderer;
const has = (id: string) => tree.root.findAll((n) => n.props.testID === id).length > 0;
const find = (id: string) => tree.root.findAll((n) => n.props.testID === id)[0];
const label = (id: string) => find(id).props.accessibilityLabel as string;
const claimGift = jest.fn();
const refresh = jest.fn(async () => undefined);

const completions = [
  { node_id: 'u1.d1.fill', day: 1, kind: 'cook', xp: 25, local_date: '2026-10-20', rescued_count: 0 },
  { node_id: 'u1.d5.rescue', day: 5, kind: 'cook', xp: 25, local_date: '2026-10-24', rescued_count: 3 },
  { node_id: 'u1.d2.sort', day: 2, kind: 'lesson', xp: 10, local_date: '2026-10-21' },
];

async function render(gift: unknown = null) {
  useAcademyStore.setState({ state: { completions, gift, gift_available: !gift } as any, claimGift, refresh } as any);
  await act(async () => {
    tree = TestRenderer.create(<AcademyGiftScreen />);
  });
}

beforeEach(() => {
  mockPlan = 'free';
  mockOwnPlan = null;
  jest.clearAllMocks();
  claimGift.mockResolvedValue({ ok: true, data: {} });
});

describe('AcademyGiftScreen', () => {
  it.each(['free', 'standard'])('offers %s the Premium week with what it includes and sourced stats, and claims it', async (plan) => {
    mockPlan = plan;
    await render();
    expect(has('academy-gift-week')).toBe(true);
    // Barcode scan left the week's list on 14 Dec 2026: it is free on every plan.
    expect(['chef', 'plan', 'scan', 'chat'].map((k) => has(`academy-gift-${k}`))).toEqual([true, true, false, true]);
    expect(find('academy-gift-chef').props.accessibilityState).toBeUndefined();
    expect(label('academy-gift-skills')).toContain('"value":"1"');
    expect(label('academy-gift-dishes')).toContain('"value":"2"');
    expect(label('academy-gift-rescued')).toContain('"value":"3"');
    await act(async () => find('button-academy.gift.week_cta').props.onPress());
    expect(claimGift).toHaveBeenCalledWith('premium.week');
    expect(mockNav.navigate).not.toHaveBeenCalled();
  });

  it('keeps amber for the gift itself: the stats are plain counts', async () => {
    await render();
    const flat = (st: unknown): Record<string, unknown> => (Array.isArray(st) ? Object.assign({}, ...st.map(flat)) : ((st as Record<string, unknown>) ?? {}));
    for (const id of ['skills', 'dishes', 'rescued']) {
      const tile = tree.root.findAll((n) => n.props.testID === `academy-gift-${id}` && n.props.style)[0];
      expect(JSON.stringify(flat(tile.props.style))).not.toMatch(/245, 193, 86|F5C156/i);
      const values = tile.findAll((n) => typeof n.props.children !== 'object' && n.props.style).map((n) => JSON.stringify(flat(n.props.style)));
      expect(values.join()).not.toMatch(/F5C156/i);
    }
  });

  it('sends an AI gift without consent to the existing consent screen, unclaimed', async () => {
    claimGift.mockResolvedValue({ ok: false, reason: 'server', code: 'AI_CONSENT_REQUIRED' });
    await render();
    await act(async () => find('button-academy.gift.week_cta').props.onPress());
    expect(mockNav.navigate).toHaveBeenCalledWith('AIConsent', { then: 'back' });
    expect(has('academy-gift-error')).toBe(false);
  });

  it('says so calmly when the claim fails', async () => {
    claimGift.mockResolvedValue({ ok: false, reason: 'network' });
    const say = jest.spyOn(require('react-native').AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
    await render();
    await act(async () => find('button-academy.gift.week_cta').props.onPress());
    expect(has('academy-gift-error')).toBe(true);
    expect(say).toHaveBeenCalledWith('academy.gift.error');
    say.mockRestore();
  });

  it('shows Premium the Game-mode line and no choice', async () => {
    mockPlan = 'premium';
    await render();
    expect(find('academy-gift-title').props.children).toBe('academy.gift.premium');
    expect(has('academy-gift-chef')).toBe(false);
    await act(async () => find('button-academy.lesson.continue').props.onPress());
    expect(mockNav.goBack).toHaveBeenCalled();
  });

  it('during the Premium week the app runs on Premium, yet the screen shows the week and its end', async () => {
    mockPlan = 'premium';
    mockOwnPlan = 'free';
    await render({ feature_key: 'premium.week', granted_at: '2026-11-09T12:00:00Z', expires_at: '2026-11-16T12:00:00Z', active: true });
    expect(find('academy-gift-title').props.children).toBe('academy.gift.title');
    expect(find('academy-gift-claimed').props.children).toContain('academy.gift.week_until');
    expect(has('academy-gift-week')).toBe(false);
  });

  it('shows a claimed gift with its end date, and an ended one calmly', async () => {
    await render({ feature_key: 'chat.premium_holo', granted_at: '2026-11-09T12:00:00Z', expires_at: '2026-11-16T12:00:00Z', active: true });
    expect(has('academy-gift-chef')).toBe(false);
    expect(find('academy-gift-claimed').props.children).toContain('academy.gift.open_until');
    expect(find('academy-gift-claimed').props.children).toContain('academy.gift.feature.chat');
    await render({ feature_key: 'chat.premium_holo', granted_at: '2026-11-01T12:00:00Z', expires_at: '2026-11-08T12:00:00Z', active: false });
    expect(find('academy-gift-claimed').props.children).toBe('academy.gift.ended');
  });
});
