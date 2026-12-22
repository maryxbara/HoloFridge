/**
 * From product → "Add your own product": the link shows only in meal mode with
 * `onCreate`, the form needs a name and kcal, refuses values over the server
 * bounds, and the product reaches `onCreate` with grams from the picker.
 */

import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string, o?: Record<string, unknown>) => (o && 'count' in o ? `${k}:${o.count}` : k), i18n: { language: 'en' } }) }));
jest.mock('@/hooks/useTheme', () => ({
  useTheme: () => ({ colors: { scheme: 'dark', text: '#fff', textSecondary: '#eee', textTertiary: '#888', deepTurquoise: '#32C0B5', critical: '#FF6B6B' } }),
}));
jest.mock('expo-camera', () => ({ CameraView: () => null, useCameraPermissions: () => [{ granted: false }, jest.fn()] }));
jest.mock('@/store/useHoloPromptStore', () => ({ holoAlert: jest.fn() }));
jest.mock('@/kcal/mealsApi', () => ({ searchFoods: jest.fn(async () => ({ ok: true, data: { items: [], attribution: '' } })), lookupBarcode: jest.fn() }));
jest.mock('@/components/ui/Card', () => {
  const { View } = require('react-native');
  return { Card: ({ children }: { children: React.ReactNode }) => <View>{children}</View> };
});
jest.mock('@/components/ui/Button', () => {
  const { Text, TouchableOpacity } = require('react-native');
  return {
    Button: ({ title, onPress, disabled }: { title: string; onPress: () => void; disabled?: boolean }) => (
      <TouchableOpacity testID={`button-${title}`} onPress={onPress} disabled={disabled} accessibilityState={{ disabled: !!disabled }}>
        <Text>{title}</Text>
      </TouchableOpacity>
    ),
  };
});
jest.mock('@/components/ui/SearchField', () => {
  const { TextInput } = require('react-native');
  return { SearchField: ({ value, onChangeText }: { value: string; onChangeText: (t: string) => void }) => <TextInput testID="search" value={value} onChangeText={onChangeText} /> };
});
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));

import { FoodSearch } from '../FoodSearch';
import { parsePer100 } from '@/kcal/helpers';

const render = (el: React.ReactElement): TestRenderer.ReactTestRenderer => {
  let r!: TestRenderer.ReactTestRenderer;
  act(() => {
    r = TestRenderer.create(el);
  });
  return r;
};

const texts = (r: TestRenderer.ReactTestRenderer) =>
  r.root
    .findAll((n) => n.type === 'Text' || (typeof n.type === 'string' && n.type === 'Text'))
    .map((n) => n.props.children)
    .flat()
    .filter((c) => typeof c === 'string');

describe('parsePer100', () => {
  it('empty is 0, comma decimals accepted, server bounds mirrored', () => {
    expect(parsePer100('', 900)).toBe(0);
    expect(parsePer100(' 311 ', 900)).toBe(311);
    expect(parsePer100('12,5', 100)).toBe(12.5);
    expect(parsePer100('901', 900)).toBeNull();
    expect(parsePer100('-1', 100)).toBeNull();
    expect(parsePer100('abc', 100)).toBeNull();
  });
});

describe('FoodSearch own product', () => {
  it('shows the link only in meal mode with onCreate', () => {
    const fridge = render(<FoodSearch mode="fridge" onSelect={jest.fn()} onCreate={jest.fn()} autoFocus={false} />);
    expect(fridge.root.findAllByProps({ testID: 'food-search-create' })).toHaveLength(0);
    const noCreate = render(<FoodSearch mode="meal" onSelect={jest.fn()} autoFocus={false} />);
    expect(noCreate.root.findAllByProps({ testID: 'food-search-create' })).toHaveLength(0);
    const meal = render(<FoodSearch mode="meal" onSelect={jest.fn()} onCreate={jest.fn()} autoFocus={false} />);
    expect(meal.root.findAllByProps({ testID: 'food-search-create' }).length).toBeGreaterThan(0);
  });

  it('form prefills the query, needs name and kcal, then logs through the grams picker', async () => {
    const onCreate = jest.fn();
    const onSelect = jest.fn();
    const r = render(<FoodSearch mode="meal" onSelect={onSelect} onCreate={onCreate} autoFocus={false} />);
    await act(async () => {
      r.root.findByProps({ testID: 'search' }).props.onChangeText('ca');
    });
    await act(async () => {
      r.root.findAllByProps({ testID: 'food-search-create' })[0].props.onPress();
    });

    const name = r.root.findByProps({ testID: 'own-name' });
    expect(name.props.value).toBe('ca');
    const cont = () => r.root.findByProps({ testID: 'button-common.continue' });
    expect(cont().props.disabled).toBe(true);

    await act(async () => {
      name.props.onChangeText("Grandma's cake");
    });
    expect(cont().props.disabled).toBe(true); // kcal still empty

    await act(async () => {
      r.root.findByProps({ testID: 'own-kcal_100g' }).props.onChangeText('950');
    });
    expect(cont().props.disabled).toBe(true); // over the server bound

    await act(async () => {
      r.root.findByProps({ testID: 'own-kcal_100g' }).props.onChangeText('311');
    });
    await act(async () => {
      r.root.findByProps({ testID: 'own-protein_100g' }).props.onChangeText('4,5');
    });
    expect(cont().props.disabled).toBe(false);

    await act(async () => {
      cont().props.onPress();
    });
    // Grams picker for the own product: 100 g default, preview from the user's kcal, own attribution.
    expect(texts(r)).toContain('food.preview_kcal:311');
    expect(texts(r)).toContain('food.own_values');
    await act(async () => {
      r.root.findByProps({ testID: 'grams-50' }).props.onPress();
    });
    expect(texts(r)).toContain('food.preview_kcal:156');
    await act(async () => {
      r.root.findByProps({ testID: 'button-kcal.log' }).props.onPress();
    });
    expect(onSelect).not.toHaveBeenCalled();
    expect(onCreate).toHaveBeenCalledWith({ name: "Grandma's cake", kcal_100g: 311, protein_100g: 4.5, carbs_100g: 0, fat_100g: 0 }, 50);
  });
});
