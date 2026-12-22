/**
 * The opened LEGRAM message: the header, what each card type shows, and what
 * its main action sends. Nothing is sent without a tap.
 */
import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { Text } from 'react-native';

const mockNavigate = jest.fn();
const mockAction = jest.fn();
const mockRead = jest.fn();
const mockRecipe = jest.fn();
const mockToast = jest.fn();
let mockFridge: string[] = [];

jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ navigate: mockNavigate }) }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (k: string, o?: Record<string, unknown>) => (o && Object.keys(o).length ? `${k}${JSON.stringify(o)}` : k),
    i18n: { language: 'en' },
  }),
}));
jest.mock('@/hooks/useTheme', () => ({
  useTheme: () => ({ colors: { scheme: 'dark', text: '#fff', textSecondary: '#ccc', textTertiary: '#888', mintTeal: '#40E0D0', luxuryBlack: '#000', cardBorder: '#222' } }),
}));
jest.mock('@/hooks/useReduceMotion', () => ({ useReduceMotion: () => true }));
jest.mock('expo-blur', () => ({ BlurView: () => null }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('@/components/ui/Modal', () => {
  const { View } = require('react-native');
  return { Modal: ({ visible, children }: { visible: boolean; children: React.ReactNode }) => (visible ? <View>{children}</View> : null) };
});
jest.mock('@/components/ui/Button', () => {
  const { Text: T, TouchableOpacity } = require('react-native');
  return {
    Button: ({ title, onPress, disabled }: { title: string; onPress: () => void; disabled?: boolean }) => (
      <TouchableOpacity onPress={onPress} disabled={disabled} accessibilityLabel={`btn:${title}`}>
        <T>{title}</T>
      </TouchableOpacity>
    ),
  };
});
jest.mock('../../bubble/TrainerOrb', () => ({ LEGRAM_MARK: 1, TrainerOrb: () => null }));
jest.mock('@/services/trainerApi', () => ({
  markTrainerThreadRead: (...a: unknown[]) => mockRead(...a),
  trainerCardAction: (...a: unknown[]) => mockAction(...a),
}));
jest.mock('@/services/recipeLibraryApi', () => ({ getRecipeLibraryById: (...a: unknown[]) => mockRecipe(...a) }));
jest.mock('@/store/useAuthStore', () => ({ useAuthStore: { getState: () => ({ session: null, user: { id: 'u1' } }) } }));
const mockFetchLists = jest.fn();
const mockLoadWeek = jest.fn();
const mockLoadToday = jest.fn();
jest.mock('@/store/useShoppingListStore', () => ({ useShoppingListStore: { getState: () => ({ fetchLists: mockFetchLists }) } }));
jest.mock('@/plan/usePlanStore', () => ({ usePlanStore: { getState: () => ({ loadWeek: mockLoadWeek, loadToday: mockLoadToday }) } }));
jest.mock('@/store/useInventoryStore', () => ({
  useInventoryStore: (sel: (s: { items: Array<{ name: string }> }) => unknown) => sel({ items: mockFridge.map((name) => ({ name })) }),
}));
jest.mock('@/store/useHoloPromptStore', () => ({ holoAlert: jest.fn() }));
jest.mock('@/store/useHoloToastStore', () => ({ holoToast: { success: (...a: unknown[]) => mockToast(...a) } }));

import { TrainerCardPreviewModal } from '../TrainerCardPreviewModal';
import type { ThreadMessage } from '@/services/trainerApi';

const card = (cardType: string | null, body: Record<string, unknown>, over: Partial<ThreadMessage> = {}): ThreadMessage => ({
  id: 'm1',
  btMessageId: 'bt1',
  sender: 'trainer',
  kind: cardType ? 'card' : 'text',
  cardType,
  body,
  replyToBtId: null,
  clientAction: null,
  delivery: 'sent',
  createdAt: '2026-11-10T18:30:00Z',
  readAt: null,
  ...over,
});

const onClose = jest.fn();
const onActionDone = jest.fn();

const open = async (message: ThreadMessage) => {
  let r!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    r = TestRenderer.create(
      <TrainerCardPreviewModal visible message={message} trainerName="Anna" onClose={onClose} onActionDone={onActionDone} />,
    );
  });
  return r;
};

const texts = (r: TestRenderer.ReactTestRenderer) => r.root.findAllByType(Text).map((t) => String(t.props.children));
const has = (r: TestRenderer.ReactTestRenderer, testID: string) => r.root.findAll((n) => n.props.testID === testID).length > 0;
const press = async (r: TestRenderer.ReactTestRenderer, title: string) => {
  await act(async () => {
    r.root.findByProps({ accessibilityLabel: `btn:${title}` }).props.onPress();
  });
};

beforeEach(() => {
  mockFridge = [];
  [mockNavigate, mockAction, mockRead, mockRecipe, mockToast, onClose, onActionDone, mockFetchLists, mockLoadWeek, mockLoadToday].forEach((m) => m.mockReset());
  mockAction.mockResolvedValue({ ok: true });
  mockRead.mockResolvedValue(undefined);
  mockRecipe.mockResolvedValue(null);
});

it('shows the trainer, the LEGRAM Coach badge and the time, and marks the message read', async () => {
  const r = await open(card('workout_note', { note: 'Easy walk tonight' }));
  expect(texts(r)).toEqual(expect.arrayContaining(['Anna', 'TRAINER.SHEET.BADGE']));
  expect(has(r, 'trainer-sheet-badge')).toBe(true);
  expect(mockRead).toHaveBeenCalledWith(['bt1']);
});

it('recipe: hero, title, tiles, what the fridge has and Holo’s hint', async () => {
  mockFridge = ['Red lentils', 'Carrot'];
  mockRecipe.mockResolvedValue({ ingredients: [{ name: 'Red lentils' }, { name: 'Carrot' }, { name: 'Coconut milk' }] });
  const r = await open(card('recipe', {
    title: 'Red lentil soup', image_url: 'https://x/y.jpg', minutes: 25, protein_g: 18, kcal: 420, holo_recipe_id: 'r-42',
  }));
  expect(mockRecipe).toHaveBeenCalledWith('r-42', undefined, 'en');
  expect(has(r, 'trainer-sheet-hero')).toBe(true);
  const all = texts(r);
  expect(all).toEqual(expect.arrayContaining(['Red lentil soup', 'trainer.sheet.minutesValue{"value":25}', 'trainer.sheet.gramsValue{"value":18}', '420']));
  expect(has(r, 'trainer-sheet-fridge')).toBe(true);
  expect(all).toEqual(expect.arrayContaining(['Red lentils', 'Carrot', 'trainer.sheet.hintExcept{"items":"Coconut milk"}']));
  await press(r, 'trainer.preview.addToPlan');
  expect(mockAction).not.toHaveBeenCalled();
  expect(texts(r)).toContain('trainer.preview.whichDay');
});

it('recipe kicker names the day only when the trainer picked one', async () => {
  const plain = await open(card('recipe', { title: 'Red lentil soup' }));
  expect(texts(plain)).toContain('TRAINER.SHEET.KICKERRECIPE');
  const dated = await open(card('recipe', { title: 'Red lentil soup', day: '2026-11-12' }));
  expect(texts(dated)).toContain('TRAINER.SHEET.KICKERRECIPEFORDAY{"DAY":"NOVEMBER 12"}');
});

it('meal plan: every day ticked, and the main action adds the ticked days', async () => {
  const r = await open(card('meal_plan', { title: 'Lean week', days: 3 }));
  const all = r.root.findAll((n) => typeof n.props.testID === 'string' && n.props.testID.startsWith('trainer-sheet-days-') && n.props.accessibilityRole === 'checkbox');
  const rows = all.filter((n, i) => all.findIndex((m) => m.props.testID === n.props.testID) === i);
  expect(rows).toHaveLength(3);
  expect(rows.every((row) => row.props.accessibilityState.checked)).toBe(true);
  await act(async () => rows[1]!.props.onPress());
  await press(r, 'trainer.preview.addDays{"count":2}');
  const [id, action, detail] = mockAction.mock.calls[0]!;
  expect([id, action, detail.meal, detail.days.length]).toEqual(['bt1', 'added_to_plan', 'dinner', 2]);
  expect(mockLoadWeek).toHaveBeenCalled();
  expect(mockLoadToday).toHaveBeenCalled();
  expect(mockToast).toHaveBeenCalledWith('trainer.preview.trainerSeesAdded{"name":"Anna"}', { title: 'trainer.sheet.addedDays{"count":2}' });
  expect(onActionDone).toHaveBeenCalled();
});

it('shopping items: what the fridge has starts unticked, and only the ticked items are added', async () => {
  mockFridge = ['Oats'];
  const r = await open(card('shopping_items', { items: [{ name: 'Oats' }, { name: 'Kefir', quantity: 1, unit: 'l' }] }));
  const row = (n: string) => r.root.find((x) => x.props.testID === `trainer-sheet-items-${n}` && x.props.accessibilityRole === 'checkbox');
  expect(row('Oats').props.accessibilityState.checked).toBe(false);
  expect(row('Kefir').props.accessibilityState.checked).toBe(true);
  expect(texts(r)).toEqual(expect.arrayContaining(['1 l', 'trainer.sheet.hintAlreadyHave{"count":1,"items":"Oats"}']));
  await press(r, 'trainer.sheet.addToList{"count":1}');
  expect(mockAction).toHaveBeenCalledWith('bt1', 'added_to_list', { itemNames: ['Kefir'] });
  expect(mockFetchLists).toHaveBeenCalledWith('u1');
});

it('note and advice: the trainer’s words in large type, and Got it just closes', async () => {
  const r = await open(card('product_advice', { title: 'Greek yogurt', note: 'Pick the plain one.' }));
  expect(r.root.findByProps({ testID: 'trainer-sheet-large' }).props.children).toBe('Pick the plain one.');
  await press(r, 'trainer.sheet.gotIt');
  expect(onClose).toHaveBeenCalled();
  expect(mockAction).not.toHaveBeenCalled();
});

it('a card already acted on has no main action', async () => {
  const r = await open(card('shopping_items', { items: [{ name: 'Kefir' }] }, { clientAction: 'added_to_list' }));
  expect(r.root.findAll((n) => typeof n.props.accessibilityLabel === 'string' && n.props.accessibilityLabel.startsWith('btn:trainer.sheet.addToList'))).toHaveLength(0);
});

it('Reply opens the thread quoting this message; Not now dismisses the card', async () => {
  const r = await open(card('workout_note', { note: 'Easy walk tonight' }));
  await press(r, 'trainer.sheet.reply');
  expect(mockNavigate).toHaveBeenCalledWith('TrainerThread', { replyTo: 'bt1' });

  const again = await open(card('workout_note', { note: 'Easy walk tonight' }));
  await press(again, 'trainer.preview.notNow');
  expect(mockAction).toHaveBeenCalledWith('bt1', 'dismissed', undefined);
});
