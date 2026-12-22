/**
 * Suggestion chips under a name field: silent while the field still holds the
 * name it opened with, one search per 200 ms pause from two characters, one
 * chip per name with kcal, a tap hands the product over and hides the row
 * until the text changes again, and nothing at all when the base has no match.
 */

import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

jest.mock('react-i18next', () => ({
  ...jest.requireActual('react-i18next'),
  useTranslation: () => ({ t: (_k: string, o?: { defaultValue?: string }) => o?.defaultValue ?? _k, i18n: { language: 'ua' } }),
}));
jest.mock('@/hooks/useTheme', () => ({
  useTheme: () => ({ colors: { scheme: 'dark', text: '#fff', textTertiary: '#888', card: 'rgba(255,255,255,0.06)', cardBorder: 'rgba(255,255,255,0.1)' } }),
}));
jest.mock('@/components/ui/HoloEmoji', () => ({ HoloEmoji: () => null }));
jest.mock('@/store/useAuthStore', () => ({
  useAuthStore: { getState: () => ({ session: null }) },
}));
const mockSearch = jest.fn();
jest.mock('@/services/productBaseSearchService', () => ({
  ...jest.requireActual('@/services/productBaseSearchService'),
  searchProductBase: (...args: unknown[]) => mockSearch(...args),
}));

import { ProductSuggestionChips, uniqueByName } from '../ProductSuggestionChips';
import type { BaseProduct } from '@/services/productBaseSearchService';

const product = (code: string, name: string, kcal: number | null = 539): BaseProduct => ({
  code, name, product_name: name, brands: null, quantity: null, categories: null, emoji: '🍫',
  kcal_per_100g: kcal, protein_per_100g: 6.3, fat_per_100g: 30.9, carbs_per_100g: 57.5, holo_grade: 'E',
});

const render = (el: React.ReactElement): TestRenderer.ReactTestRenderer => {
  let r!: TestRenderer.ReactTestRenderer;
  act(() => {
    r = TestRenderer.create(el);
  });
  return r;
};
// TouchableOpacity renders several nested nodes carrying the same testID; keep the outermost (the one with onPress from us).
const chips = (r: TestRenderer.ReactTestRenderer) =>
  r.root.findAllByProps({ testID: 's-chip' }).filter((n) => n.parent?.props.testID !== 's-chip');
const settle = async () => {
  await act(async () => {
    jest.advanceTimersByTime(250);
    await Promise.resolve();
  });
};

beforeEach(() => {
  jest.useFakeTimers();
  mockSearch.mockReset();
  mockSearch.mockResolvedValue([product('1', 'Нутелла'), product('2', 'Нутелла', 540), product('3', 'Nutella Biscuits', 522)]);
});
afterEach(() => jest.useRealTimers());

describe('uniqueByName', () => {
  it('keeps one product per name, case-insensitively', () => {
    expect(uniqueByName([product('1', 'Nutella'), product('2', 'nutella'), product('3', 'Nutella Biscuits')]).map((p) => p.code)).toEqual(['1', '3']);
  });
});

describe('ProductSuggestionChips', () => {
  it('stays silent while the field holds the name it opened with', async () => {
    const r = render(<ProductSuggestionChips testID="s" query="Nutella" onPick={jest.fn()} />);
    await settle();
    expect(mockSearch).not.toHaveBeenCalled();
    expect(chips(r)).toHaveLength(0);
  });

  it('searches once the user has typed two characters, after the pause, in the app language', async () => {
    const r = render(<ProductSuggestionChips testID="s" query="" onPick={jest.fn()} />);
    act(() => r.update(<ProductSuggestionChips testID="s" query="N" onPick={jest.fn()} />));
    await settle();
    expect(mockSearch).not.toHaveBeenCalled();
    act(() => r.update(<ProductSuggestionChips testID="s" query="Nu" onPick={jest.fn()} />));
    act(() => r.update(<ProductSuggestionChips testID="s" query="Nut" onPick={jest.fn()} />));
    await settle();
    expect(mockSearch).toHaveBeenCalledTimes(1);
    expect(mockSearch).toHaveBeenCalledWith('Nut', 'ua', 10);
    expect(chips(r)).toHaveLength(2); // the two "Нутелла" rows collapse into one chip
    const labels = chips(r).map((c) => c.props.accessibilityLabel);
    expect(labels).toEqual(['Нутелла, 539 kcal', 'Nutella Biscuits, 522 kcal']);
  });

  it('hands the product over on tap and hides until the text changes again', async () => {
    const onPick = jest.fn();
    const r = render(<ProductSuggestionChips testID="s" query="" onPick={onPick} />);
    act(() => r.update(<ProductSuggestionChips testID="s" query="Nut" onPick={onPick} />));
    await settle();
    act(() => chips(r)[0].props.onPress());
    expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ code: '1', name: 'Нутелла' }));
    // The screen writes the picked name into the field: no chips for it.
    act(() => r.update(<ProductSuggestionChips testID="s" query="Нутелла" onPick={onPick} />));
    await settle();
    expect(chips(r)).toHaveLength(0);
    // Typing on again brings them back.
    act(() => r.update(<ProductSuggestionChips testID="s" query="Нутелла б" onPick={onPick} />));
    await settle();
    expect(chips(r).length).toBeGreaterThan(0);
  });

  it('renders nothing when the base has no match', async () => {
    mockSearch.mockResolvedValue([]);
    const r = render(<ProductSuggestionChips testID="s" query="" onPick={jest.fn()} />);
    act(() => r.update(<ProductSuggestionChips testID="s" query="zzzqqq" onPick={jest.fn()} />));
    await settle();
    expect(r.toJSON()).toBeNull();
  });

  it('ignores a late answer to an earlier query', async () => {
    let resolveFirst!: (rows: BaseProduct[]) => void;
    mockSearch.mockImplementationOnce(() => new Promise((res) => { resolveFirst = res; }));
    const r = render(<ProductSuggestionChips testID="s" query="" onPick={jest.fn()} />);
    act(() => r.update(<ProductSuggestionChips testID="s" query="Nut" onPick={jest.fn()} />));
    await settle();
    act(() => r.update(<ProductSuggestionChips testID="s" query="Acti" onPick={jest.fn()} />));
    mockSearch.mockResolvedValueOnce([product('9', 'Activia', 74)]);
    await settle();
    await act(async () => {
      resolveFirst([product('1', 'Нутелла')]);
      await Promise.resolve();
    });
    expect(chips(r).map((c) => c.props.accessibilityLabel)).toEqual(['Activia, 74 kcal']);
  });
});
