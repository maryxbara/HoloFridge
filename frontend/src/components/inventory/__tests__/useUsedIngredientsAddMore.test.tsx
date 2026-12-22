/**
 * "Add more" on the Used Ingredients preview, shared by Update inventory and a
 * recipe's "I cooked this": each source is opened to hand its rows back to the
 * screen it came from, and a hand-back joins the open list without replacing it.
 */

import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

const mockNavigate = jest.fn();
const mockAlert = jest.fn();
let mockPremium = true;

jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ navigate: mockNavigate }) }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('expo-image-picker', () => ({ requestCameraPermissionsAsync: jest.fn(async () => ({ status: 'granted' })) }));
jest.mock('@/store/useHoloPromptStore', () => ({ holoAlert: (...a: unknown[]) => mockAlert(...a) }));
jest.mock('@/store/useUserStore', () => ({ useUserStore: () => ({ isPremium: mockPremium }) }));
jest.mock('@/hooks/useProductTranslation', () => ({ useProductTranslation: () => ({ getTranslatedName: (n: string) => n }) }));
jest.mock('@/store/useInventoryStore', () => ({
  useInventoryStore: {
    getState: () => ({
      items: [
        { id: 'carrot', name: 'Carrot', quantity: 5, unit: 'pcs', category: 'vegetables', location: 'fridge' },
        { id: 'milk', name: 'Milk', quantity: 1, unit: 'L', category: 'dairy', location: 'fridge' },
      ],
    }),
  },
}));
jest.mock('@/store/useFamilyStore', () => {
  const state = { showFamilyItems: false, familyItems: [] };
  const useFamilyStore = (sel: (s: typeof state) => unknown) => sel(state);
  useFamilyStore.getState = () => state;
  return { useFamilyStore };
});

import { handBackUsedDrafts, useUsedIngredientsAddMore, type UsedDraftsTarget } from '../useUsedIngredientsAddMore';
import type { UsedIngredientRow } from '../UsedIngredientsPreview';
import type { UsedIngredientDraft } from '@/utils/usedIngredientDrafts';

type Api = ReturnType<typeof useUsedIngredientsAddMore>;

function mount(target: UsedDraftsTarget, initial: UsedIngredientRow[] = []) {
  const state = { rows: initial, selected: new Set(initial.map((r) => r.id)) };
  let api!: Api;
  const Host: React.FC<{ addDrafts?: UsedIngredientDraft[]; addKey?: number }> = ({ addDrafts, addKey }) => {
    const [rows, setRows] = React.useState(initial);
    const [selected, setSelected] = React.useState(state.selected);
    state.rows = rows;
    state.selected = selected;
    api = useUsedIngredientsAddMore({ target, addDrafts, addKey, setRows, setSelected });
    return null;
  };
  let r!: TestRenderer.ReactTestRenderer;
  act(() => {
    r = TestRenderer.create(<Host />);
  });
  return {
    state,
    api: () => api,
    handBack: (addDrafts: UsedIngredientDraft[], addKey: number) => act(() => r.update(<Host addDrafts={addDrafts} addKey={addKey} />)),
    unmount: () => act(() => r.unmount()),
  };
}

beforeEach(() => {
  mockNavigate.mockClear();
  mockAlert.mockClear();
  mockPremium = true;
});

describe('useUsedIngredientsAddMore', () => {
  it('opens each source to hand back to the recipe', async () => {
    const m = mount('RecipeDetail');
    act(() => m.api().voice());
    act(() => m.api().manual());
    await act(async () => m.api().photo());
    expect(mockNavigate.mock.calls).toEqual([
      ['HoloVoice', { mode: 'consume', append: true, appendTo: 'RecipeDetail' }],
      ['AddManualSelect', { mode: 'consume', append: true, appendTo: 'RecipeDetail' }],
      ['Scan', { mode: 'multi', target: 'consume', append: true, appendTo: 'RecipeDetail' }],
    ]);
    m.unmount();
  });

  it('keeps Update inventory on its own route', () => {
    const m = mount('UsedIngredients');
    act(() => m.api().voice());
    expect(mockNavigate).toHaveBeenCalledWith('HoloVoice', { mode: 'consume', append: true });
    m.unmount();
  });

  it('sends Voice to Pricing below Premium', () => {
    mockPremium = false;
    const m = mount('RecipeDetail');
    act(() => m.api().voice());
    expect(mockNavigate).toHaveBeenCalledWith('Pricing', expect.objectContaining({ sourceFeature: 'voice.add_items', requiredPlan: 'premium' }));
    m.unmount();
  });

  it('adds handed-back products to the open list and ticks them, naming what is not in the fridge', () => {
    const tomato = { id: 'tomato', ingredientName: 'Tomato', inventoryItem: { id: 'tomato', name: 'Tomato', quantity: 3, unit: 'pcs' }, recipeQuantity: 2, recipeUnit: 'pcs' } as UsedIngredientRow;
    const m = mount('RecipeDetail', [tomato]);
    m.handBack([{ name: 'Carrot', amount: 2, unit: 'pcs' }, { name: 'Saffron', amount: 1, unit: 'g' }], 1);
    expect(m.state.rows.map((r) => [r.id, r.recipeQuantity])).toEqual([['tomato', 2], ['carrot', 2]]);
    expect([...m.state.selected].sort()).toEqual(['carrot', 'tomato']);
    expect(mockAlert).toHaveBeenCalledWith('updateInventory.title', 'updateInventory.notInFridge');
    m.unmount();
  });

  it('returns to the screen that opened the source', () => {
    const popTo = jest.fn();
    handBackUsedDrafts({ popTo }, 'RecipeDetail', [{ name: 'Milk', amount: 0.2, unit: 'L' }]);
    handBackUsedDrafts({ popTo }, undefined, []);
    expect(popTo.mock.calls[0][0]).toBe('RecipeDetail');
    expect(popTo.mock.calls[0][1]).toEqual(expect.objectContaining({ addDrafts: [{ name: 'Milk', amount: 0.2, unit: 'L' }] }));
    expect(popTo.mock.calls[0][2]).toEqual({ merge: true });
    expect(popTo.mock.calls[1][0]).toBe('UsedIngredients');
  });
});
