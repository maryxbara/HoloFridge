import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

jest.mock('@/utils/storage', () => ({ zustandStorage: { getItem: () => null, setItem: () => undefined, removeItem: () => undefined } }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string, o?: any) => (o?.name ? `${k}:${o.name}` : k) }) }));
jest.mock('expo-haptics', () => ({ impactAsync: () => Promise.resolve(), ImpactFeedbackStyle: { Light: 'light' } }));
jest.mock('@/store/useAuthStore', () => ({ useAuthStore: (sel: any) => sel({ user: { id: 'u' } }) }));
const mockAdd = jest.fn(async () => ({}));
jest.mock('@/store/useInventoryStore', () => ({ useInventoryStore: { getState: () => ({ addItem: mockAdd }) } }));
const mockSuccess = jest.fn();
jest.mock('@/store/useHoloToastStore', () => ({ holoToast: { success: (...a: any[]) => mockSuccess(...a), error: jest.fn() } }));
jest.mock('@/features/subscription/useInventoryLimitGate', () => ({ useInventoryLimitGate: () => () => false }));
jest.mock('@/lib/emoji/resolveProductEmoji', () => ({ resolveProductEmoji: (_n: string, _c: string, e?: string) => e ?? '🍽️' }));
jest.mock('@/components/lux/kit', () => {
  const { Text, View, TouchableOpacity } = require('react-native');
  return {
    useLux: () => ({ ink: '#fff', muted: '#999', teal: '#2EC4B6', gold: '#D9C08A', cardBorder: '#333', line: '#222' }),
    LuxCard: ({ children }: any) => <View>{children}</View>,
    Eyebrow: ({ text }: any) => <Text>{text}</Text>,
    EmojiTile: () => null,
    Pill: ({ label, onPress, testID }: any) => <TouchableOpacity onPress={onPress} testID={testID}><Text>{label}</Text></TouchableOpacity>,
    LuxSheet: ({ visible, children, testID }: any) => (visible ? <View testID={testID}>{children}</View> : null),
  };
});

jest.mock('@/services/api', () => ({}));
let mockLists: any[] = [];
jest.mock('@/store/useShoppingListStore', () => ({ useShoppingListStore: (sel: any) => sel({ lists: mockLists }) }));
jest.mock('@/utils/productDetection', () => ({ getProductCategory: (n: string) => (n === 'Yogurt' ? { category: 'dairy', location: 'fridge' } : { category: 'other', location: 'pantry' }) }));

import { UsualsCard } from '@/components/inventory/UsualsCard';
import { useProductHistoryStore } from '@/store/useProductHistoryStore';

const has = (r: TestRenderer.ReactTestRenderer, id: string) => r.root.findAll((n) => n.props.testID === id).length > 0;

beforeEach(() => {
  mockLists = [];
  useProductHistoryStore.setState({ books: {} });
  mockAdd.mockClear();
});

it('shows nothing before there is any history', () => {
  let r: TestRenderer.ReactTestRenderer;
  act(() => { r = TestRenderer.create(<UsualsCard inFridge={[]} />); });
  expect(r!.toJSON()).toBeNull();
});

it('offers the usuals that are not in the fridge, and one tap puts one back', async () => {
  const rec = useProductHistoryStore.getState().record;
  rec('u', { name: 'Milk', category: 'dairy', location: 'fridge', unit: 'l', quantity: 1, emoji: '🥛' }, 'added');
  rec('u', { name: 'Milk' }, 'used');
  rec('u', { name: 'Eggs' }, 'added');
  rec('u', { name: 'Eggs' }, 'added');
  let r: TestRenderer.ReactTestRenderer;
  act(() => { r = TestRenderer.create(<UsualsCard inFridge={['Eggs']} />); });
  expect(has(r!, 'fridge-usual-milk')).toBe(true);
  expect(has(r!, 'fridge-usual-eggs')).toBe(false);
  await act(async () => { r!.root.find((n) => n.props.testID === 'fridge-usual-milk').props.onPress(); });
  expect(mockAdd).toHaveBeenCalledWith(expect.objectContaining({ name: 'Milk', category: 'dairy', location: 'fridge', unit: 'l', quantity: 1 }), { locationSource: 'auto' });
  expect(mockSuccess).toHaveBeenCalledWith('usuals.added:Milk');
});

it('History lists what came in and what was used', () => {
  useProductHistoryStore.getState().record('u', { name: 'Rice' }, 'added');
  let r: TestRenderer.ReactTestRenderer;
  act(() => { r = TestRenderer.create(<UsualsCard inFridge={['Rice']} />); });
  act(() => { r!.root.find((n) => n.props.testID === 'fridge-usuals-history').props.onPress(); });
  expect(has(r!, 'fridge-history-sheet')).toBe(true);
});


const line = (name: string, day: string) => ({ id: `${name}-${day}`, name, quantity: 1, unit: 'pcs', aisle_category: 'dairy', is_checked: true, created_at: `${day}T09:00:00`, updated_at: `${day}T10:00:00` });
const daysAgo = (n: number) => { const d = new Date(); d.setDate(d.getDate() - n); return d.toISOString().slice(0, 10); };

it('before the fridge has history, offers what the shopping list says they keep buying', async () => {
  mockLists = [
    { id: 'a', created_at: `${daysAgo(20)}T08:00:00`, updated_at: `${daysAgo(20)}T10:00:00`, items: [line('Yogurt', daysAgo(20)), line('Bread', daysAgo(20))] },
    { id: 'b', created_at: `${daysAgo(10)}T08:00:00`, updated_at: `${daysAgo(10)}T10:00:00`, items: [line('Yogurt', daysAgo(10))] },
  ];
  let r: TestRenderer.ReactTestRenderer;
  act(() => { r = TestRenderer.create(<UsualsCard inFridge={[]} />); });
  expect(has(r!, 'fridge-usual-yogurt')).toBe(true);
  expect(has(r!, 'fridge-usual-bread')).toBe(false);
  await act(async () => { r!.root.find((n) => n.props.testID === 'fridge-usual-yogurt').props.onPress(); });
  expect(mockAdd).toHaveBeenCalledWith(expect.objectContaining({ name: 'Yogurt', category: 'dairy', location: 'fridge' }), { locationSource: 'auto' });
});

it('does not offer a bought usual that is already in the fridge', () => {
  mockLists = [
    { id: 'a', created_at: `${daysAgo(20)}T08:00:00`, updated_at: `${daysAgo(20)}T10:00:00`, items: [line('Yogurt', daysAgo(20))] },
    { id: 'b', created_at: `${daysAgo(10)}T08:00:00`, updated_at: `${daysAgo(10)}T10:00:00`, items: [line('Yogurt', daysAgo(10))] },
  ];
  let r: TestRenderer.ReactTestRenderer;
  act(() => { r = TestRenderer.create(<UsualsCard inFridge={['yogurt']} />); });
  expect(r!.toJSON()).toBeNull();
});
