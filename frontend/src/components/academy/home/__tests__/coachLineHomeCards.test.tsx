/**
 * Coach Line Home cards (coach_line on): the Coach card (avatar ring, unread
 * dot, "YOUR TRAINER", name, last line, Open) and the Use Soon card (clock
 * tile, "USE SOON", the plural count, the products, Open) share the Academy
 * card's layout, so all three are one height. With coach_line off both keep
 * their current look.
 */

import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { StyleSheet, Text, View } from 'react-native';

let mockLine = true;
const mockNavigate = jest.fn();
const mockItems: { value: unknown[] } = { value: [] };

jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ navigate: mockNavigate }) }));
jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (k: string, o?: Record<string, unknown>) => (o && Object.keys(o).length ? `${k}${JSON.stringify(o)}` : k), i18n: { language: 'en' } }),
}));
jest.mock('@/hooks/useTheme', () => ({
  useTheme: () => ({ colors: { scheme: 'dark', text: '#fff', textSecondary: '#eee', textTertiary: '#888', deepTurquoise: '#32C0B5', luxuryBlack: '#000', cardBorder: '#222', background: '#0A0A0A', divider: '#333' } }),
}));
jest.mock('@/hooks/useSafeIsFocused', () => ({ useSafeIsFocused: () => true }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('@/utils/productIcons', () => ({ getProductIcon: () => '•' }));
jest.mock('expo-image', () => {
  const { View: V } = require('react-native');
  return { Image: ({ style }: { style: unknown }) => <V testID="card-art" style={style} /> };
});
jest.mock('@/academy/poses', () => ({ poseArt: () => 1 }));
jest.mock('@/components/ui/Card', () => {
  const { View: V } = require('react-native');
  return { Card: ({ children, padding }: { children: React.ReactNode; padding?: number }) => <V testID="card" style={{ padding, borderWidth: 1 }}>{children}</V> };
});
jest.mock('@/store/useAuthStore', () => ({ useAuthStore: Object.assign(() => true, { getState: () => ({ session: null }) }) }));
jest.mock('@/services/api', () => ({ apiClient: { get: jest.fn(async () => ({ success: false })), post: jest.fn(async () => ({ success: false })) } }));
jest.mock('@/services/featureFlags', () => ({
  isFeatureEnabled: (k: string) => (k === 'coach_line' ? mockLine : k === 'home_v2'),
  getFeatureFlags: () => ({}),
}));
jest.mock('@/i18n', () => ({ __esModule: true, default: { language: 'en', t: (k: string) => k, getResourceBundle: () => undefined } }));
jest.mock('@/utils/productNameTranslation', () => ({ translateProductName: (n: string) => n }));
jest.mock('@/components/holo/HoloTrigger', () => ({ HoloTrigger: () => null }));
jest.mock('@/components/holo/SuggestionBubbles', () => ({ SuggestionBubbles: () => null }));
jest.mock('@/health/flow', () => ({ openHealthConnection: jest.fn() }));
jest.mock('@/utils/storage', () => ({ zustandStorage: { getItem: () => null, setItem: () => undefined, removeItem: () => undefined } }));
jest.mock('@/store/useInventoryStore', () => ({ useInventoryStore: (sel: (s: unknown) => unknown) => sel({ items: mockItems.value, isLoading: false }) }));

import { AcademyHomeCardView } from '@/components/academy/AcademyHomeCard';
import { TrainerWidgetCard } from '../AcademyHomeWidgets';
import { UseSoonWidget } from '@/widgets/widgets/UseSoonWidget';

const mount = (el: React.ReactElement) => {
  let r!: TestRenderer.ReactTestRenderer;
  act(() => { r = TestRenderer.create(el); });
  return r;
};
const texts = (r: TestRenderer.ReactTestRenderer) => r.root.findAllByType(Text).map((n) => [n.props.children].flat().join(''));
const has = (r: TestRenderer.ReactTestRenderer, id: string) => r.root.findAll((n) => n.props.testID === id && typeof n.type === 'string').length > 0;

const day = (offset: number) => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const item = (name: string, offset: number) => ({ id: name, name, quantity: 1, location: 'fridge', expiration_date: day(offset) });

/**
 * The card's rendered height from its layout: padding and border, then the
 * taller of the 56 pt art and the text column (each line's margin plus line
 * height). The pill (34 pt) is shorter than both.
 */
function cardHeight(r: TestRenderer.ReactTestRenderer): number {
  const card = r.root.findAll((n) => n.props.testID === 'card' && typeof n.type === 'string')[0]!;
  const cs = StyleSheet.flatten(card.props.style);
  const row = card.findAll((n) => typeof n.type === 'string' && StyleSheet.flatten(n.props.style)?.flexDirection === 'row')[0]!;
  const kids = row.children.filter((c): c is TestRenderer.ReactTestInstance => typeof c !== 'string');
  const heightOf = (n: TestRenderer.ReactTestInstance): number => {
    const s = StyleSheet.flatten(n.props.style) ?? {};
    if (typeof s.height === 'number') return s.height;
    if (n.type === Text || (n.type as unknown) === 'Text') return (s.marginTop ?? 0) + (s.lineHeight ?? 0);
    const inner = n.children.filter((c): c is TestRenderer.ReactTestInstance => typeof c !== 'string').map(heightOf);
    // Composites pass their style down to a host view: only hosts count margins.
    if (typeof n.type !== 'string') return Math.max(0, ...inner);
    return (s.marginTop ?? 0) + (s.flexDirection === 'row' ? Math.max(0, ...inner) : inner.reduce((a, b) => a + b, 0));
  };
  const content = Math.max(...kids.map(heightOf));
  return content + 2 * (cs.padding as number) + 2 * (cs.borderWidth as number);
}

const academy = () => mount(<AcademyHomeCardView m={{ card: { kind: 'path', day: 3, days: 21, done: 0, total: 2, doneToday: false }, streak: 3, xp: 0, day: 3 }} onPress={jest.fn()} />);

beforeEach(() => {
  mockLine = true;
  mockNavigate.mockReset();
  mockItems.value = [];
});

describe('Coach card (coach_line on)', () => {
  it('shows the avatar ring with an unread dot, "YOUR TRAINER", the name and the last line', () => {
    const onOpen = jest.fn();
    const r = mount(<TrainerWidgetCard w={{ name: 'Mariia', line: 'Thank you', unread: 2, action: null } as never} onOpen={onOpen} />);
    expect(has(r, 'home-coach-avatar')).toBe(true);
    expect(has(r, 'home-coach-avatar-dot')).toBe(true);
    expect(texts(r)).toEqual(expect.arrayContaining(['HOME.COACH.EYEBROW', 'Mariia', 'Thank you', 'MA', 'home.academy.cta.open']));
    expect(texts(r).some((s) => s.startsWith('academy.widget.trainer.new'))).toBe(false);
    act(() => r.root.findAll((n) => n.props.testID === 'home-academy-trainer-open' && typeof n.props.onPress === 'function')[0]!.props.onPress());
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it('reads "No new messages." without a line, and has no dot when all is read', () => {
    const r = mount(<TrainerWidgetCard w={{ name: 'Mariia', line: null, unread: 0, action: null } as never} onOpen={jest.fn()} />);
    expect(has(r, 'home-academy-trainer-empty')).toBe(true);
    expect(texts(r)).toContain('home.coach.empty');
    expect(has(r, 'home-coach-avatar-dot')).toBe(false);
  });

  it('is the Academy card’s height', () => {
    const r = mount(<TrainerWidgetCard w={{ name: 'Mariia', line: 'Thank you', unread: 1, action: null } as never} onOpen={jest.fn()} />);
    expect(cardHeight(r)).toBe(cardHeight(academy()));
  });

  it('keeps the current card with coach_line off', () => {
    mockLine = false;
    const r = mount(<TrainerWidgetCard w={{ name: 'Mariia', line: 'Thank you', unread: 1, action: null } as never} onOpen={jest.fn()} />);
    expect(has(r, 'home-coach-avatar')).toBe(false);
    expect(texts(r)).toContain('ACADEMY.WIDGET.TRAINER.EYEBROW');
  });
});

describe('Use Soon card (coach_line on)', () => {
  it('counts what ends soon with the plural key and lists the soonest three', () => {
    mockItems.value = [item('Rice', 30), item('Yogurt', 2), item('Milk', 0), item('Eggs', 1), item('Cream', 2)];
    const r = mount(<UseSoonWidget size="large" />);
    expect(texts(r)).toEqual(expect.arrayContaining(['WIDGETS.NAMES.USE_SOON', 'widgets.use_soon.count{"count":4}', 'Milk, Eggs, Yogurt', 'home.academy.cta.open']));
    act(() => r.root.findAll((n) => n.props.testID === 'widget-use-soon' && typeof n.props.onPress === 'function')[0]!.props.onPress());
    expect(mockNavigate).toHaveBeenCalledWith('Inventory', { openExpiring: true });
  });

  it('nothing ending soon: "All clear." and the empty line, no button', () => {
    mockItems.value = [item('Rice', 30)];
    const r = mount(<UseSoonWidget size="large" />);
    expect(texts(r)).toEqual(expect.arrayContaining(['widgets.use_soon.clear', 'widgets.use_soon.empty']));
    expect(has(r, 'widget-use-soon-open')).toBe(false);
  });

  it('is the Academy card’s height, with and without products', () => {
    const height = cardHeight(academy());
    mockItems.value = [item('Milk', 0)];
    expect(cardHeight(mount(<UseSoonWidget size="large" />))).toBe(height);
    mockItems.value = [];
    expect(cardHeight(mount(<UseSoonWidget size="large" />))).toBe(height);
  });

  it('keeps the current widget with coach_line off', () => {
    mockLine = false;
    mockItems.value = [item('Milk', 0)];
    const r = mount(<UseSoonWidget size="large" />);
    expect(r.root.findAll((n) => n.props.testID === 'widget-use-soon-row' && typeof n.type === 'string')).toHaveLength(1);
    expect(texts(r)).not.toContain('widgets.use_soon.clear');
  });
});
