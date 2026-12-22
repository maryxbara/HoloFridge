/**
 * The photo meal review rows (12 Oct): a doubtful row (low confidence or still
 * unmatched) has a small pencil right after its name that opens the food
 * search — no "Edit" or "Pick a match" buttons. "Edit manually" (15 Oct) turns
 * every row yellow with a pencil in place so any product can be replaced. A row
 * no database had is Holo's own estimate: counted, marked "~", and labelled so.
 */

import React from 'react';
import { StyleSheet } from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string, o?: Record<string, unknown>) => (o && 'food' in o ? `${k}(${o.food})` : k) }) }));
jest.mock('@/hooks/useTheme', () => ({
  useTheme: () => ({ colors: { scheme: 'dark', text: '#fff', textSecondary: '#eee', textTertiary: '#888', deepTurquoise: '#32C0B5', warning: '#F5C156', divider: '#333', cardBorder: '#222', fresh: '#3CCB7F', mintTeal: '#7EB7BF', goldDark: '#B8860B', critical: '#FF6B6B', luxuryBlack: '#0A0A0A', whiteGlacier: '#FFFFFF', primary: '#32C0B5' } }),
}));
jest.mock('@/kcal/useKcalPrefs', () => ({
  useKcalPrefs: (sel: (s: { showGrade: boolean; setShowGrade: (v: boolean) => void }) => unknown) => sel({ showGrade: true, setShowGrade: jest.fn() }),
}));
jest.mock('@/components/holo/HoloTrigger', () => ({ HoloTrigger: () => null }));
jest.mock('@/components/holo/SuggestionBubbles', () => ({ SuggestionBubbles: () => null }));
jest.mock('@/components/ui/Card', () => {
  const { View } = require('react-native');
  return { Card: ({ children }: { children: React.ReactNode }) => <View>{children}</View> };
});
jest.mock('@/components/ui/Button', () => {
  const { Text } = require('react-native');
  return { Button: ({ title, onPress }: { title: string; onPress?: () => void }) => <Text onPress={onPress}>{title}</Text> };
});
jest.mock('@expo/vector-icons', () => {
  const { View } = require('react-native');
  return { Ionicons: ({ name }: { name: string }) => <View testID={`icon-${name}`} /> };
});

import { PhotoMealResult, type PhotoMealResultProps } from '../PhotoMealResult';
import type { PreviewItem } from '@/kcal/photoApi';

const row = (over: Partial<PreviewItem>): PreviewItem => ({
  idx: 0,
  name: 'Tofu',
  name_en: 'tofu',
  grams: 120,
  confidence: 'high',
  db_source: 'fatsecret',
  db_ref: 'fs-tofu',
  food_name: 'Tofu',
  inventory_item_id: null,
  kcal: 173,
  protein_g: 17,
  carbs_g: 3,
  fat_g: 10,
  presets: [90, 120, 150],
  ...over,
});

const ITEMS: PreviewItem[] = [
  row({ idx: 0 }),
  row({ idx: 1, name: 'Red chili', db_source: 'ai', db_ref: null, food_name: null, confidence: 'low', estimate: true, grams: 10, kcal: 4 }),
  row({ idx: 2, name: 'Crushed peanuts', confidence: 'low', grams: 25, kcal: 143 }),
  row({ idx: 3, name: 'Green vegetables', db_source: 'unmatched', db_ref: null, food_name: null, confidence: 'low', kcal: 0 }),
];

function props(onPick: jest.Mock): PhotoMealResultProps {
  return {
    preview: { preview_id: 'p', items: ITEMS, totals: { kcal: 320, protein_g: 0, carbs_g: 0, fat_g: 0 }, kcal_low: null, kcal_high: null, is_estimate: true, expires_in: 900 } as any,
    photoUri: 'file://x.jpg',
    slot: 'lunch',
    onSlot: jest.fn(),
    portion: 1,
    onPortion: jest.fn(),
    grams: {},
    onGrams: jest.fn(),
    picks: {},
    removed: {},
    onToggleRemoved: jest.fn(),
    onPick,
    totals: { kcal: 320, low: null, high: null },
    todayKcal: 0,
    target: null,
    fridgeToggle: { visible: false, on: false, onChange: jest.fn(), names: [] },
    unmatchedLeft: true,
    anyLeft: true,
    saving: false,
    onLog: jest.fn(),
    onRetake: jest.fn(),
    onSaveAsMeal: null,
  };
}

const textIn = (r: TestRenderer.ReactTestRenderer, testID: string): string => {
  const node = r.root.findAll((n) => n.props.testID === testID && typeof n.type === 'string')[0];
  const out: string[] = [];
  const walk = (n: TestRenderer.ReactTestInstance | string) => {
    if (typeof n === 'string') return void out.push(n);
    n.children.forEach(walk);
  };
  walk(node);
  return out.join('');
};

describe('PhotoMealResult rows', () => {
  it('shows a pencil after the name on doubtful rows only, and no Edit / Pick a match buttons', () => {
    const onPick = jest.fn();
    let r!: TestRenderer.ReactTestRenderer;
    act(() => {
      r = TestRenderer.create(<PhotoMealResult {...props(onPick)} />);
    });
    const pencils = (idx: number) => r.root.findAll((n) => n.props.testID === `photo-edit-${idx}` && typeof n.type === 'string');
    expect(pencils(0)).toHaveLength(0);
    expect(pencils(1)).toHaveLength(1);
    expect(pencils(2)).toHaveLength(1);
    expect(pencils(3)).toHaveLength(1);
    expect(r.root.findAll((n) => n.props.testID === 'icon-pencil').length).toBeGreaterThanOrEqual(3);

    const strings = r.root.findAll((n) => typeof n.type === 'string').flatMap((n) => n.children.filter((c): c is string => typeof c === 'string'));
    expect(strings).not.toContain('meal.pick_match');
    expect(strings).not.toContain('common.edit');

    act(() => r.root.findAll((n) => n.props.testID === 'photo-edit-2' && typeof n.props.onPress === 'function')[0].props.onPress());
    expect(onPick).toHaveBeenCalledWith(2);
    act(() => r.unmount());
  });

  it('"Edit manually" gives every row a pencil and a trash icon in place (text colour unchanged); pencil opens the search, trash removes; "Done" ends it', () => {
    const onPick = jest.fn();
    const p = props(onPick);
    let r!: TestRenderer.ReactTestRenderer;
    act(() => {
      r = TestRenderer.create(<PhotoMealResult {...p} />);
    });
    const button = () => r.root.findAll((n) => n.props.testID === 'photo-edit-manually' && typeof n.type === 'string')[0];
    const label = () => textIn(r, 'photo-edit-manually');
    const byId = (id: string) => r.root.findAll((n) => n.props.testID === id && typeof n.type === 'string');
    const press = (id: string) => act(() => r.root.findAll((n) => n.props.testID === id && typeof n.props.onPress === 'function')[0].props.onPress());
    const nameColor = (idx: number) => {
      const row = byId(`photo-row-${idx}`)[0];
      const name = row.findAll((n) => n.type === 'Text' && n.props.numberOfLines === 1)[0];
      return StyleSheet.flatten(name.props.style).color;
    };
    expect(label()).toBe('photo.edit_manually');
    expect(byId('photo-edit-0')).toHaveLength(0);
    expect(byId('photo-trash-0')).toHaveLength(0);
    expect(nameColor(0)).toBe('#fff');

    act(() => button().findAll((n) => typeof n.props.onPress === 'function')[0].props.onPress());
    expect(label()).toBe('common.done');
    for (const idx of [0, 1, 2, 3]) {
      expect(byId(`photo-edit-${idx}`)).toHaveLength(1);
      expect(byId(`photo-trash-${idx}`)).toHaveLength(1);
    }
    expect(nameColor(0)).toBe('#fff');
    expect(byId('icon-trash-outline')).toHaveLength(4);

    press('photo-edit-0');
    expect(onPick).toHaveBeenCalledWith(0);
    press('photo-trash-1');
    expect(p.onToggleRemoved).toHaveBeenCalledWith(1);

    act(() => button().findAll((n) => typeof n.props.onPress === 'function')[0].props.onPress());
    expect(label()).toBe('photo.edit_manually');
    expect(byId('photo-edit-0')).toHaveLength(0);
    expect(byId('photo-trash-0')).toHaveLength(0);
    act(() => r.unmount());
  });

  it('a removed row in edit mode shows undo instead of trash', () => {
    const p = { ...props(jest.fn()), removed: { 0: true } };
    let r!: TestRenderer.ReactTestRenderer;
    act(() => {
      r = TestRenderer.create(<PhotoMealResult {...p} />);
    });
    act(() => r.root.findAll((n) => n.props.testID === 'photo-edit-manually' && typeof n.type === 'string')[0].findAll((n) => typeof n.props.onPress === 'function')[0].props.onPress());
    const row = r.root.findAll((n) => n.props.testID === 'photo-row-0' && typeof n.type === 'string')[0];
    expect(row.findAll((n) => n.props.testID === 'icon-arrow-undo-outline' && typeof n.type === 'string')).toHaveLength(1);
    expect(row.findAll((n) => n.props.testID === 'icon-trash-outline' && typeof n.type === 'string')).toHaveLength(0);
    expect(row.findAll((n) => n.props.testID === 'photo-edit-0' && typeof n.type === 'string')).toHaveLength(0);
    act(() => r.unmount());
  });

  it("labels a row no database had as Holo's estimate and counts it with ~", () => {
    let r!: TestRenderer.ReactTestRenderer;
    act(() => {
      r = TestRenderer.create(<PhotoMealResult {...props(jest.fn())} />);
    });
    expect(textIn(r, 'photo-estimate-1')).toBe('photo.estimate_ai');
    expect(textIn(r, 'photo-row-1')).toContain('~4');
    expect(textIn(r, 'photo-row-3')).toContain('photo.unmatched');
    act(() => r.unmount());
  });

  it('shows the likely range, the recommended figure and the least certain item; "Use recommended" sets each row to its recommended grams', () => {
    const toast: PreviewItem[] = [
      row({ idx: 0, name: 'Toast', grams: 100, kcal: 252, presets: [75, 100, 125], grams_min: 70, grams_max: 120, grams_recommended: 97, confidence: 'med' }),
      row({ idx: 1, name: 'Feta', grams: 20, kcal: 53, presets: [15, 20, 25], grams_min: 10, grams_max: 35, grams_recommended: 22, confidence: 'low' }),
    ];
    const base = props(jest.fn());
    const p: PhotoMealResultProps = {
      ...base,
      preview: { ...base.preview, items: toast, range: { kcal_min: 202, kcal_max: 394 } },
      totals: { kcal: 305, low: null, high: null },
      unmatchedLeft: false,
    };
    let r!: TestRenderer.ReactTestRenderer;
    act(() => {
      r = TestRenderer.create(<PhotoMealResult {...p} />);
    });
    const byId = (id: string) => r.root.findAll((n) => n.props.testID === id && typeof n.type === 'string');
    const press = (id: string) => act(() => r.root.findAll((n) => n.props.testID === id && typeof n.props.onPress === 'function')[0].props.onPress());

    expect(textIn(r, 'photo-range')).toBe('PHOTO.LIKELY_LABEL  202–394');
    expect(textIn(r, 'photo-recommended')).toBe('holoChatV2.photo.kcal');
    expect(byId('photo-least-certain')).toHaveLength(0);
    expect(textIn(r, 'photo-least-toggle')).toBe('kcal.grade_show');
    press('photo-least-toggle');
    expect(textIn(r, 'photo-least-toggle')).toBe('kcal.grade_hide');
    expect(textIn(r, 'photo-least-certain')).toContain('Feta');
    expect(byId('photo-use-recommended')[0].props.accessibilityLabel).toContain('photo.use_recommended');

    press('photo-use-recommended');
    expect(p.onGrams).toHaveBeenCalledWith(0, 97);
    expect(p.onGrams).toHaveBeenCalledWith(1, 22);

    act(() => r.update(<PhotoMealResult {...p} grams={{ 0: 97, 1: 22 }} totals={{ kcal: 302, low: null, high: null }} />));
    expect(byId('photo-use-recommended')[0].props.accessibilityLabel).toContain('photo.back_to_estimate');
    (p.onGrams as jest.Mock).mockClear();
    press('photo-use-recommended');
    expect(p.onGrams).toHaveBeenCalledWith(0, 100);
    expect(p.onGrams).toHaveBeenCalledWith(1, 20);

    press('photo-grams-1');
    expect(byId('photo-likely-1')).toHaveLength(1);
    expect(textIn(r, 'photo-row-1')).toContain('photo.recommended_chip · 22 g');
    act(() => r.unmount());
  });

  it('a kcal typed in, or stepped on the line, sets the rows to the grams for that amount; a row set by hand then keeps its grams', () => {
    const toast: PreviewItem[] = [
      row({ idx: 0, name: 'Toast', grams: 100, kcal: 252, presets: [75, 100, 125], grams_min: 70, grams_max: 120, grams_recommended: 97, confidence: 'med' }),
      row({ idx: 1, name: 'Feta', grams: 20, kcal: 53, presets: [15, 20, 25], grams_min: 10, grams_max: 35, grams_recommended: 22, confidence: 'low' }),
    ];
    const base = props(jest.fn());
    const p: PhotoMealResultProps = {
      ...base,
      preview: { ...base.preview, items: toast, range: { kcal_min: 202, kcal_max: 394 } },
      totals: { kcal: 305, low: null, high: null },
      unmatchedLeft: false,
    };
    let r!: TestRenderer.ReactTestRenderer;
    act(() => {
      r = TestRenderer.create(<PhotoMealResult {...p} />);
    });
    const node = (id: string) => r.root.findAll((n) => n.props.testID === id && typeof n.type === 'string')[0];

    const shown = () => Object.fromEntries((p.onGrams as jest.Mock).mock.calls) as Record<number, number>;
    const total = (g: Record<number, number>) => Math.round((252 * g[0]) / 100) + Math.round((53 * g[1]) / 20);
    expect(r.root.findAll((n) => n.props.testID === 'photo-range-bubble')).toHaveLength(0);
    act(() => node('photo-kcal-input').props.onFocus());
    act(() => node('photo-kcal-input').props.onChangeText('394'));
    expect(r.root.findAll((n) => n.props.testID === 'photo-range-bubble' && typeof n.type === 'string')).toHaveLength(1);
    expect(shown()).toEqual({ 0: 119.4, 1: 35 });
    expect(total(shown())).toBe(394);

    (p.onGrams as jest.Mock).mockClear();
    act(() => node('photo-kcal-input').props.onChangeText('202'));
    expect(shown()).toEqual({ 0: 69.4, 1: 10 });
    expect(total(shown())).toBe(202);

    (p.onGrams as jest.Mock).mockClear();
    act(() => node('photo-range-track').props.onAccessibilityAction({ nativeEvent: { actionName: 'increment' } }));
    expect((p.onGrams as jest.Mock).mock.calls.map((c) => c[0]).sort()).toEqual([0, 1]);

    act(() => r.update(<PhotoMealResult {...p} grams={{ 1: 30 }} />));
    act(() => r.root.findAll((n) => n.props.testID === 'photo-grams-1' && typeof n.props.onPress === 'function')[0].props.onPress());
    act(() => r.root.findAll((n) => n.props.accessibilityLabel === 'food.custom_grams' && typeof n.props.onChangeText === 'function')[0].props.onChangeText('30'));
    (p.onGrams as jest.Mock).mockClear();
    act(() => node('photo-kcal-input').props.onChangeText('300'));
    expect((p.onGrams as jest.Mock).mock.calls.map((c) => c[0])).toEqual([0]);
    act(() => r.unmount());
  });

  it('has no estimate block for a preview without gram ranges', () => {
    let r!: TestRenderer.ReactTestRenderer;
    act(() => {
      r = TestRenderer.create(<PhotoMealResult {...props(jest.fn())} />);
    });
    expect(r.root.findAll((n) => n.props.testID === 'photo-estimate')).toHaveLength(0);
    act(() => r.unmount());
  });

  it('shows meal macros and a Holo grade on the summary', () => {
    let r!: TestRenderer.ReactTestRenderer;
    act(() => {
      r = TestRenderer.create(<PhotoMealResult {...props(jest.fn())} />);
    });
    expect(r.root.findAll((n) => n.props.testID === 'meal-macros' && typeof n.type === 'string').length).toBe(1);
    expect(r.root.findAll((n) => n.props.testID === 'holo-grade-scale' && typeof n.type === 'string').length).toBe(1);
    expect(r.root.findAll((n) => n.props.testID === 'holo-grade-note')).toHaveLength(0);
    expect(r.root.findAll((n) => n.props.testID === 'holo-grade-toggle' && typeof n.type === 'string').length).toBe(1);
    act(() => r.unmount());
  });
});
