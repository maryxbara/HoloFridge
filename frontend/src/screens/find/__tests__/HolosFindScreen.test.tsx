import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

const mockNavigate = jest.fn();
const mockGoBack = jest.fn();
let mockParams: Record<string, unknown> | undefined;
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: mockNavigate, goBack: mockGoBack }),
  useRoute: () => ({ params: mockParams }),
  useIsFocused: () => true,
}));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (k: string, o?: Record<string, unknown>) => (o && Object.keys(o).length ? `${k}${JSON.stringify(o)}` : k), i18n: { language: 'en' } }),
}));
jest.mock('@/hooks/useTheme', () => ({
  useTheme: () => ({ colors: { scheme: 'dark', text: '#fff', textSecondary: '#eee', textTertiary: '#888', deepTurquoise: '#32C0B5', card: '#111', cardBorder: '#222', divider: '#333' } }),
}));
jest.mock('@/hooks/useReduceMotion', () => ({ useReduceMotion: () => false }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('@/components/ui/ScreenBackground', () => ({ ScreenBackground: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('@/components/holo/chatV2/HoloDisc', () => ({ HoloDisc: () => null }));
jest.mock('@/components/ui/Button', () => {
  const { Text, TouchableOpacity } = require('react-native');
  return {
    Button: ({ title, onPress, disabled }: { title: string; onPress: () => void; disabled?: boolean }) => (
      <TouchableOpacity onPress={onPress} disabled={disabled} testID={`button-${title}`}>
        <Text>{title}</Text>
      </TouchableOpacity>
    ),
  };
});
jest.mock('@/hooks/useProductTranslation', () => ({ useProductTranslation: () => ({ getTranslatedName: (n: string) => n }) }));
jest.mock('@/store/useAuthStore', () => ({ useAuthStore: (sel: (s: { user: unknown }) => unknown) => sel({ user: { id: 'u1' } }) }));

const tip = (n: number, productKeys: string[] = [], category: string | null = null) => ({ id: `t${n}`, n, productKeys, category, text: { en: `Tip ${n}` } });
let mockTips: ReturnType<typeof tip>[] | null = [];
let mockSaved: string[] | null = [];
let mockToday: { tip: ReturnType<typeof tip>; reason: unknown } | null = null;
let mockOpenedReason: unknown = null;
const mockToggle = jest.fn(async () => true);
jest.mock('@/find/useHoloFind', () => ({
  useHoloFindData: () => ({ tips: mockTips, saved: mockSaved }),
  useTodaysFind: () => mockToday,
  useFindReason: (t: unknown) => (t ? mockOpenedReason : null),
  useHoloFind: (sel: (s: unknown) => unknown) => sel({ toggleSave: mockToggle }),
}));

import { HolosFindScreen } from '../HolosFindScreen';

let mounted: TestRenderer.ReactTestRenderer | null = null;
async function render() {
  let r!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    r = TestRenderer.create(<HolosFindScreen />);
  });
  mounted = r;
  return r;
}
afterEach(() => {
  act(() => mounted?.unmount());
  mounted = null;
});
const has = (r: TestRenderer.ReactTestRenderer, id: string) => r.root.findAll((n) => n.props.testID === id).length > 0;
const text = (r: TestRenderer.ReactTestRenderer, id: string) => {
  const node = r.root.findAll((n) => n.props.testID === id)[0];
  return [node.props.children].flat().join('');
};
const press = async (r: TestRenderer.ReactTestRenderer, id: string) => {
  const node = r.root.findAll((n) => n.props.testID === id && typeof n.props.onPress === 'function')[0];
  await act(async () => node.props.onPress());
};
const savedCards = (r: TestRenderer.ReactTestRenderer) =>
  r.root.findAll((n) => typeof n.props.testID === 'string' && /^find-saved-\d+$/.test(n.props.testID) && typeof n.props.onPress === 'function', { deep: false });
const lines = (r: TestRenderer.ReactTestRenderer, n: number) =>
  r.root.findAll((x) => x.props.testID === `find-saved-text-${n}` && typeof x.type !== 'string')[0].props.numberOfLines;
const flat = (style: unknown) => Object.assign({}, ...[style].flat(Infinity).filter(Boolean));

beforeEach(() => {
  mockParams = undefined;
  mockTips = [tip(1, ['cucumber', 'apple']), tip(2, ['tomato']), tip(3)];
  mockSaved = ['t3'];
  mockToday = null;
  mockOpenedReason = null;
  mockToggle.mockClear();
  mockGoBack.mockClear();
});

describe("Holo's find screen", () => {
  it('two-product find: №, the tip, "both at home", Save; the count sits on the collection, not the card', async () => {
    mockToday = { tip: mockTips![0], reason: { kind: 'both' } };
    const r = await render();
    expect(text(r, 'find-eyebrow')).toBe('find.eyebrow{"n":1}');
    expect(text(r, 'find-text')).toBe('Tip 1');
    expect(text(r, 'find-reason')).toBe('find.reason_both');
    expect(has(r, 'button-find.save')).toBe(true);
    expect(r.root.findAll((n) => typeof n.props.testID === 'string' && n.props.testID.startsWith('button-find.collection'))).toHaveLength(0);
    expect(text(r, 'find-count')).toBe('find.collection_count{"saved":1,"total":3}');
  });

  it('one-product find names the item inside the sentence; Save stores it', async () => {
    mockToday = { tip: mockTips![1], reason: { kind: 'item', item: 'Cherry Tomatoes' } };
    const r = await render();
    expect(text(r, 'find-reason')).toBe('find.reason_item{"item":"cherry tomatoes"}');
    await press(r, 'button-find.save');
    expect(mockToggle).toHaveBeenCalledWith('u1', 't2');
  });

  it('a general find has no reason line; a saved one says Saved and one tap un-saves it', async () => {
    mockToday = { tip: mockTips![2], reason: null };
    const r = await render();
    expect(has(r, 'find-reason')).toBe(false);
    const saved = r.root.findAll((n) => n.props.testID === 'button-find.saved' && typeof n.props.onPress === 'function')[0];
    expect(saved.props.disabled).toBe(false);
    await press(r, 'button-find.saved');
    expect(mockToggle).toHaveBeenCalledWith('u1', 't3');
  });

  it('nothing saved: "0 of total", the empty line, no cards and no placeholder slots', async () => {
    mockSaved = [];
    mockToday = { tip: mockTips![0], reason: { kind: 'both' } };
    const r = await render();
    expect(text(r, 'find-count')).toBe('find.collection_count{"saved":0,"total":3}');
    expect(has(r, 'find-progress')).toBe(true);
    expect(text(r, 'find-empty')).toBe('find.collection_empty');
    expect(savedCards(r)).toHaveLength(0);
  });

  it('three saved of five: one card each, newest first and lit, nothing for unsaved tips', async () => {
    mockTips = [tip(1), tip(2), tip(3), tip(4), tip(5)];
    mockSaved = ['t4', 't1', 't2'];
    mockToday = { tip: mockTips[3], reason: null };
    const r = await render();
    expect(text(r, 'find-count')).toBe('find.collection_count{"saved":3,"total":5}');
    expect(has(r, 'find-empty')).toBe(false);
    const cards = savedCards(r);
    expect(cards.map((c) => c.props.testID)).toEqual(['find-saved-4', 'find-saved-1', 'find-saved-2']);
    expect(flat(cards[0].props.style).borderColor).toBe('rgba(50, 192, 181, 0.45)');
    expect(flat(cards[1].props.style).borderColor).toBe('rgba(255, 255, 255, 0.09)');
  });

  it('a saved card opens in place to the full text and closes again; the top card stays', async () => {
    mockToday = { tip: mockTips![0], reason: { kind: 'both' } };
    const r = await render();
    expect(lines(r, 3)).toBe(2);
    await press(r, 'find-saved-3');
    expect(lines(r, 3)).toBeUndefined();
    expect(text(r, 'find-text')).toBe('Tip 1');
    await press(r, 'find-saved-3');
    expect(lines(r, 3)).toBe(2);
  });

  it('opened from Holo with a tip id: that find is on the card', async () => {
    mockParams = { tipId: 't2' };
    mockToday = { tip: mockTips![0], reason: { kind: 'both' } };
    const r = await render();
    expect(text(r, 'find-text')).toBe('Tip 2');
  });

  it('no tips in the table: nothing to show, back', async () => {
    mockTips = [];
    const r = await render();
    expect(has(r, 'find-card')).toBe(false);
    expect(has(r, 'find-collection')).toBe(false);
    expect(mockGoBack).toHaveBeenCalled();
  });
});
