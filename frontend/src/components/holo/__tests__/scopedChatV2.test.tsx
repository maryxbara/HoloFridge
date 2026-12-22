/**
 * Scoped chats in chat v2 (mockups docs/mockups/chats, 9 Oct): "Make it for
 * 4" is recognised and scaled from the recipe's own lines; a proposal becomes
 * a list of toggled changes whose total follows the toggles and whose apply
 * set is exactly the ones left on; Undo is the inverse set; the swap picker
 * offers its buttons only for an option the swap plan can apply.
 */
import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }),
  useIsFocused: () => true,
}));
jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) => (opts && Object.keys(opts).length ? `${key}:${JSON.stringify(opts)}` : key),
    i18n: { language: 'en' },
  }),
}));
jest.mock('@/hooks/useTheme', () => ({
  useTheme: () => ({
    colors: { scheme: 'dark', text: '#fff', textSecondary: '#eee', textTertiary: '#888', deepTurquoise: '#32C0B5', mintTeal: '#7FE0D6', card: '#111', cardBorder: '#222', surface: '#121212', background: '#0A0A0A', critical: '#FF6B6B', luxuryBlack: '#0A0A0A' },
  }),
}));
jest.mock('@expo/vector-icons', () => {
  const { Text } = require('react-native');
  return { Ionicons: ({ name }: { name: string }) => <Text>{name}</Text> };
});
jest.mock('@/components/holo/HoloHologram', () => {
  const { View } = require('react-native');
  return { HoloHologram: () => <View testID="hologram" /> };
});
jest.mock('@/components/ui/HoloEmoji', () => {
  const { Text } = require('react-native');
  return { HoloEmoji: ({ name }: { name?: string }) => <Text>{name ?? ''}</Text> };
});
jest.mock('@/utils/reportAiContent', () => ({ presentReportAiDialog: jest.fn() }));

import { detectServingsRequest, formatAmount, scaleIngredients, servingsShortfall } from '@/components/holo/chatV2/servingsScale';
import { changesTotal, inverseItems, itemsToApply, proposalChanges, signedMoney } from '@/components/holo/chatV2/listChanges';
import { ListChangesCard } from '@/components/holo/chatV2/ListChangesCard';
import { ServingsScaleCard } from '@/components/holo/chatV2/ServingsScaleCard';
import { SwapOptionsCard } from '@/components/holo/chatV2/SwapOptionsCard';
import { ScopedAttachmentCard } from '@/components/holo/chatV2/ScopedChatParts';
import type { ShoppingChatListItem, ShoppingProposal } from '@/features/holoShoppingChat/types';

let renderer: TestRenderer.ReactTestRenderer | null = null;
afterEach(() => {
  act(() => renderer?.unmount());
  renderer = null;
});

const byId = (id: string) => renderer!.root.findAll((n) => typeof n.type === 'string' && n.props?.testID === id);
const press = (id: string) => {
  const node = renderer!.root.findAll((n) => n.props?.testID === id && typeof n.props.onPress === 'function')[0];
  if (!node) throw new Error(`no pressable ${id}`);
  act(() => node.props.onPress());
};
const leaves = (): string => {
  const out: string[] = [];
  const walk = (node: unknown) => {
    if (node == null) return;
    if (typeof node === 'string') out.push(node);
    else if (Array.isArray(node)) node.forEach(walk);
    else if (typeof node === 'object' && 'children' in (node as object)) walk((node as { children: unknown }).children);
  };
  walk(renderer!.toJSON());
  return out.join('|');
};

const same = (a: string, b: string) => a.toLowerCase().includes(b.toLowerCase()) || b.toLowerCase().includes(a.toLowerCase());

/* ------------------------------------------------------------ servings */

describe('servings scaling', () => {
  it('recognises a servings request in English and Ukrainian, not an amount or a time', () => {
    expect(detectServingsRequest('Make it for 4.', 2)).toBe(4);
    expect(detectServingsRequest('for 4 people please', 2)).toBe(4);
    expect(detectServingsRequest('6 servings', 2)).toBe(6);
    expect(detectServingsRequest('Зроби на 4 порції.', 2)).toBe(4);
    expect(detectServingsRequest('на 3', 2)).toBe(3);
    expect(detectServingsRequest('2x', 2)).toBe(4);
    expect(detectServingsRequest('double it', 3)).toBe(6);
    expect(detectServingsRequest('half of it', 4)).toBe(2);
    expect(detectServingsRequest('cook it for 20 minutes', 2)).toBeNull();
    expect(detectServingsRequest('do I need 200 g for this?', 2)).toBeNull();
    expect(detectServingsRequest('Make it for 2.', 2)).toBeNull();
    expect(detectServingsRequest('What can I use instead of olive oil?', 2)).toBeNull();
    expect(detectServingsRequest('for 40', 2)).toBeNull();
  });

  it('multiplies every amount and keeps lines without one aside', () => {
    const scale = scaleIngredients(['Quinoa (430 g)', 'Cucumber (300 g)', '2 eggs', 'salt to taste'], 2, 4);
    expect(scale.rows.map((r) => [r.name, r.from, r.to])).toEqual([
      ['Quinoa', '430 g', '860 g'],
      ['Cucumber', '300 g', '600 g'],
      ['eggs', '2', '4'],
    ]);
    expect(scale.unscaled).toEqual(['salt to taste']);
    expect(formatAmount(1.25, 'kg')).toBe('1.3 kg');
  });

  it('names the first thing the fridge cannot cover', () => {
    const scale = scaleIngredients(['Quinoa (430 g)', 'Cucumber (300 g)'], 2, 4);
    expect(servingsShortfall(scale, [{ name: 'Quinoa', quantity: 660, unit: 'g' }, { name: 'Cucumber', quantity: 2, unit: 'pcs' }], same)).toEqual({ name: 'Quinoa', amount: '200 g', missing: false });
    expect(servingsShortfall(scale, [{ name: 'Cucumber', quantity: 900, unit: 'g' }], same)).toEqual({ name: 'Quinoa', amount: '860 g', missing: true });
    expect(servingsShortfall(scale, [{ name: 'Quinoa', quantity: 1000, unit: 'g' }, { name: 'Cucumber', quantity: 2, unit: 'pcs' }], same)).toBeNull();
  });

  it('draws four rows, "+N more", and the two buttons', () => {
    const scale = scaleIngredients(['A (1 g)', 'B (1 g)', 'C (1 g)', 'D (1 g)', 'E (1 g)', 'F (1 g)'], 1, 2);
    const onUse = jest.fn();
    const onAdd = jest.fn();
    act(() => {
      renderer = TestRenderer.create(
        <ServingsScaleCard scale={scale} shortfall={{ name: 'A', amount: '1 g', missing: false }} caloriesPerServing={410} onUse={onUse} onAddShortfall={onAdd} />
      );
    });
    expect(byId('servings-scale-row-3')).toHaveLength(1);
    expect(byId('servings-scale-row-4')).toHaveLength(0);
    expect(leaves()).toContain('holoChatV2.scoped.more_rows:{"count":2}');
    expect(leaves()).toContain('holoChatV2.scoped.kcal_stay:{"kcal":410}');
    press('servings-scale-more');
    expect(byId('servings-scale-row-5')).toHaveLength(1);
    press('servings-scale-use');
    expect(onUse).toHaveBeenCalledWith(2);
    press('servings-scale-add');
    expect(onAdd).toHaveBeenCalledWith({ name: 'A', amount: '1 g', missing: false });
  });
});

/* -------------------------------------------------------------- changes */

const list: ShoppingChatListItem[] = [
  { name: 'Sardines', displayName: 'Sardines', quantity: 1, unit: 'pcs', quantityText: '× 1', category: 'fish' },
  { name: 'Lemon juice', displayName: 'Lemon juice', quantity: 1, unit: 'pcs', quantityText: '× 1' },
  { name: 'Milk', displayName: 'Milk', quantity: 1, unit: 'l', quantityText: '1 l' },
  { name: 'Bread', displayName: 'Bread', quantity: 1, unit: 'pcs', quantityText: '× 1' },
];
const proposal: ShoppingProposal = {
  summary: 'Four upgrades.',
  items: [
    { name: 'Sardines in olive oil', quantity: 1, unit: 'pcs', category: 'fish', action: 'replace', replaces: 'Sardines', reason: 'MSC certified' },
    { name: 'Fresh lemons', quantity: 2, unit: 'pcs', category: 'produce', action: 'replace', replaces: 'Lemon juice', reason: 'brighter dressing' },
    { name: 'Milk', quantity: 2, unit: 'l', category: 'dairy', action: 'add' },
    { name: 'Bread', quantity: 1, unit: 'pcs', category: 'bakery', action: 'keep' },
    { name: 'Olive oil', quantity: 1, unit: 'pcs', category: 'pantry', action: 'add', reason: 'for the dressing' },
    { name: 'Bread', quantity: 1, unit: 'pcs', category: 'bakery', action: 'remove' },
  ],
};
const prices: Record<string, number> = { sardines: 200, 'sardines in olive oil': 320, 'lemon juice': 100, 'fresh lemons': 70, milk: 110, 'olive oil': 450, bread: 150 };
const priceMinor = (name: string, qty: number) => {
  const unit = prices[name.toLowerCase()];
  return unit == null ? null : unit * qty;
};
const euro = (minor: number) => `€${(minor / 100).toFixed(2)}`;

describe('list changes', () => {
  it('turns a proposal into replace / update / add / remove changes and skips keep', () => {
    const changes = proposalChanges(proposal, list, same, priceMinor);
    expect(changes.map((c) => [c.kind, c.before?.name, c.after?.name, c.deltaMinor])).toEqual([
      ['replace', 'Sardines', 'Sardines in olive oil', 120],
      ['replace', 'Lemon juice', 'Fresh lemons', 40],
      ['update', 'Milk', 'Milk', 110],
      ['add', undefined, 'Olive oil', 450],
      ['remove', 'Bread', undefined, -150],
    ]);
    expect(signedMoney(120, euro)).toBe('+€1.20');
    expect(signedMoney(-150, euro)).toBe('−€1.50');
  });

  it('totals only the enabled changes and applies exactly those', () => {
    const changes = proposalChanges(proposal, list, same, priceMinor);
    const enabled = new Set(changes.filter((c) => c.kind !== 'add').map((c) => c.id));
    expect(changesTotal(changes, enabled)).toEqual({ count: 4, deltaMinor: 120 });
    const items = itemsToApply(changes, enabled);
    expect(items.map((i) => [i.action, i.name, i.replaces])).toEqual([
      ['replace', 'Sardines in olive oil', 'Sardines'],
      ['replace', 'Fresh lemons', 'Lemon juice'],
      ['replace', 'Milk', 'Milk'],
      ['remove', 'Bread', undefined],
    ]);
  });

  it('undo is the inverse set through the same apply path', () => {
    const changes = proposalChanges(proposal, list, same, priceMinor);
    expect(inverseItems(changes).map((i) => [i.action, i.name, i.replaces, i.quantity])).toEqual([
      ['replace', 'Sardines', 'Sardines in olive oil', 1],
      ['replace', 'Lemon juice', 'Fresh lemons', 1],
      ['replace', 'Milk', 'Milk', 1],
      ['remove', 'Olive oil', undefined, 1],
      ['add', 'Bread', undefined, 1],
    ]);
  });

  it('the card follows its toggles and never applies more than what is on', () => {
    const changes = proposalChanges(proposal, list, same, priceMinor);
    const onApply = jest.fn();
    const onKeep = jest.fn();
    act(() => {
      renderer = TestRenderer.create(<ListChangesCard changes={changes} displayName={(n) => n} formatMinor={euro} onApply={onApply} onKeep={onKeep} note="Estimated prices" />);
    });
    expect(leaves()).toContain('holoChatV2.scoped.changes_count:{"count":5}');
    expect(leaves()).toContain('+€5.70');
    const toggle = renderer!.root.findAll((n) => n.props?.testID === 'list-changes-toggle-3' && typeof n.props.onValueChange === 'function')[0];
    act(() => toggle.props.onValueChange(false));
    expect(leaves()).toContain('holoChatV2.scoped.changes_count:{"count":4}');
    expect(leaves()).toContain('+€1.20');
    press('list-changes-apply');
    expect(onApply).toHaveBeenCalledTimes(1);
    expect(onApply.mock.calls[0][0].map((c: { kind: string }) => c.kind)).toEqual(['replace', 'replace', 'update', 'remove']);
    press('list-changes-keep');
    expect(onKeep).toHaveBeenCalled();
  });
});

/* ---------------------------------------------------------------- swaps */

describe('swap options', () => {
  const options = [
    { name: 'Greek yogurt', amount: '2 tbsp', note: 'Creamy, a little tangy' },
    { name: 'Avocado', amount: '¼', note: 'Richer' },
    { name: 'Lemon juice', amount: '1 tbsp' },
  ];

  it('marks what is at home and offers the buttons only for an applicable option', () => {
    const onApply = jest.fn();
    act(() => {
      renderer = TestRenderer.create(<SwapOptionsCard options={options} atHome={new Set([0, 2])} applicable={new Set([0])} onApply={onApply} />);
    });
    expect(byId('swap-options-at-home-0')).toHaveLength(1);
    expect(byId('swap-options-at-home-1')).toHaveLength(0);
    expect(byId('swap-options-save')).toHaveLength(1);
    press('swap-options-today');
    expect(onApply).toHaveBeenCalledWith(0, 'today');
    press('swap-options-option-1');
    expect(byId('swap-options-save')).toHaveLength(0);
  });

  it('is informational without a plan', () => {
    act(() => {
      renderer = TestRenderer.create(<SwapOptionsCard options={options} atHome={new Set()} applicable={new Set()} />);
    });
    expect(byId('swap-options-save')).toHaveLength(0);
    expect(leaves()).toContain('Greek yogurt · 2 tbsp');
  });
});

/* ----------------------------------------------------------- attachment */

describe('attachment card', () => {
  it('joins the meta parts with middle dots and toggles', () => {
    const onToggle = jest.fn();
    act(() => {
      renderer = TestRenderer.create(
        <ScopedAttachmentCard title="Quinoa bowl" meta={[{ text: '22 min' }, { text: '2 servings' }, { text: '8 of 9 at home', accent: true }]} expanded={false} onToggle={onToggle} />
      );
    });
    expect(leaves()).toContain('22 min| · |2 servings| · |8 of 9 at home');
    press('scoped-attachment');
    expect(onToggle).toHaveBeenCalled();
  });
});
