/**
 * Shopping List redesign (screens 01/02/07/08): every control reports the tap
 * to the screen and nothing else; the old actions stay reachable (remove in
 * edit mode, quantity, recipe "Select all", menu items, chat from the bubbles).
 */

import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) => (opts && 'count' in opts ? `${key}:${opts.count}` : key),
  }),
}));
jest.mock('@/hooks/useTheme', () => ({
  useTheme: () => ({
    colors: {
      scheme: 'dark', text: '#fff', textSecondary: '#eee', textTertiary: '#888', deepTurquoise: '#32C0B5', mintTeal: '#6FD6CB', warning: '#F5A524',
      card: '#111', cardBorder: '#222', divider: '#333', surface: '#121212', background: '#0A0A0A', critical: '#FF6B6B', luxuryBlack: '#0A0A0A', gold: '#D4AF37',
    },
  }),
}));
jest.mock('@/components/ui/Card', () => {
  const { View } = require('react-native');
  return { Card: ({ children }: { children: React.ReactNode }) => <View>{children}</View> };
});
jest.mock('@/components/ui/HoloEmoji', () => {
  const { Text } = require('react-native');
  return { HoloEmoji: ({ emoji }: { emoji: string }) => <Text>{emoji}</Text> };
});
jest.mock('@/components/holo/GlowBubble', () => {
  const { TouchableOpacity, View } = require('react-native');
  return {
    glowBubbleText: {},
    GlowBubble: ({ children, onPress, testID }: { children: React.ReactNode; onPress?: () => void; testID?: string }) =>
      onPress ? <TouchableOpacity onPress={onPress} testID={testID}>{children}</TouchableOpacity> : <View testID={testID}>{children}</View>,
  };
});
jest.mock('react-native-gesture-handler/ReanimatedSwipeable', () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock('react-native-reanimated', () => {
  const { View } = require('react-native');
  return { __esModule: true, default: { View }, useAnimatedStyle: () => ({}) };
});
jest.mock('react-native-svg', () => {
  const { View } = require('react-native');
  return { __esModule: true, default: View, Circle: View };
});
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('expo-blur', () => ({ BlurView: () => null }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));

import { ShoppingItemRow, type ShoppingItemRowProps } from '../ShoppingItemRow';
import { ShoppingWeekCard } from '../ShoppingWeekCard';
import { ShoppingRecipeCard } from '../ShoppingRecipeCard';
import { ShoppingAisleCard } from '../ShoppingAisleCard';
import { ShoppingMoreMenu } from '../ShoppingMoreMenu';
import { StartShoppingBar } from '../StartShoppingBar';
import { ShoppingDailyBubble, ShoppingHoloBubbles, type BubbleView } from '../ShoppingHoloBubbles';

const renderers: TestRenderer.ReactTestRenderer[] = [];
const render = (el: React.ReactElement) => {
  let r!: TestRenderer.ReactTestRenderer;
  act(() => {
    r = TestRenderer.create(el);
  });
  renderers.push(r);
  return r;
};
const find = (r: TestRenderer.ReactTestRenderer, id: string) => r.root.findAll((n) => n.props.testID === id && typeof n.props.onPress === 'function')[0];
const press = (r: TestRenderer.ReactTestRenderer, id: string) => act(() => find(r, id).props.onPress());
const texts = (r: TestRenderer.ReactTestRenderer) =>
  r.root.findAllByType(require('react-native').Text).map((n) => String(Array.isArray(n.props.children) ? n.props.children.join('') : n.props.children));

beforeEach(() => {
  jest.spyOn(require('react-native').AccessibilityInfo, 'isReduceMotionEnabled').mockReturnValue(new Promise(() => undefined));
});
afterEach(() => renderers.splice(0).forEach((r) => act(() => r.unmount())));

const rowProps = (over: Partial<ShoppingItemRowProps> = {}): ShoppingItemRowProps => ({
  id: 'a',
  name: 'Milk',
  emoji: '🥛',
  checked: false,
  reason: { text: 'running low', icon: 'hourglass-outline', tone: 'warning' },
  quantityLabel: '2',
  canStep: true,
  canDecrement: true,
  onDecrement: jest.fn(),
  onIncrement: jest.fn(),
  onQuantityPress: jest.fn(),
  onPress: jest.fn(),
  onLongPress: jest.fn(),
  editMode: false,
  canDelete: true,
  onRemove: jest.fn(),
  showDivider: false,
  ...over,
});

describe('ShoppingItemRow', () => {
  it('shows name, reason and quantity; each control fires its own handler once', () => {
    const p = rowProps();
    const r = render(<ShoppingItemRow {...p} />);
    expect(texts(r)).toEqual(expect.arrayContaining(['Milk', 'running low', '2']));
    expect(texts(r).some((s) => s.includes('⏳'))).toBe(false);
    press(r, 'row-a');
    press(r, 'row-a-plus');
    press(r, 'row-a-minus');
    press(r, 'row-a-qty');
    expect(p.onPress).toHaveBeenCalledTimes(1);
    expect(p.onIncrement).toHaveBeenCalledTimes(1);
    expect(p.onDecrement).toHaveBeenCalledTimes(1);
    expect(p.onQuantityPress).toHaveBeenCalledTimes(1);
    expect(p.onRemove).not.toHaveBeenCalled();
    act(() => find(r, 'row-a').props.onLongPress());
    expect(p.onLongPress).toHaveBeenCalledTimes(1);
  });

  it('weight lines have no stepper; the quantity stays editable', () => {
    const r = render(<ShoppingItemRow {...rowProps({ canStep: false, quantityLabel: '500 g' })} />);
    expect(find(r, 'row-a-plus')).toBeUndefined();
    expect(find(r, 'row-a-minus')).toBeUndefined();
    expect(find(r, 'row-a-qty')).toBeTruthy();
  });

  it('edit mode swaps the stepper for Remove; a family line without rights has none', () => {
    const p = rowProps({ editMode: true });
    const r = render(<ShoppingItemRow {...p} />);
    expect(find(r, 'row-a-plus')).toBeUndefined();
    press(r, 'row-a-remove');
    expect(p.onRemove).toHaveBeenCalledTimes(1);
    const r2 = render(<ShoppingItemRow {...rowProps({ editMode: true, canDelete: false })} />);
    expect(find(r2, 'row-a-remove')).toBeUndefined();
  });

  it('a tappable reason opens its target (recipe)', () => {
    const onReason = jest.fn();
    const r = render(<ShoppingItemRow {...rowProps({ reason: { text: 'Shakshuka', icon: 'restaurant', tone: 'recipe', onPress: onReason } })} />);
    press(r, 'row-a-reason');
    expect(onReason).toHaveBeenCalledTimes(1);
  });

  it('an item already in the fridge says At home, not "!"; a tap explains how much', () => {
    const onToggle = jest.fn();
    const closed = render(<ShoppingItemRow {...rowProps({ duplicate: { open: false, text: 'Already have 2 pcs at home', onToggle } })} />);
    expect(texts(closed)).toContain('shoppingV3.reason.atHome');
    expect(texts(closed)).not.toContain('!');
    expect(texts(closed)).not.toContain('Already have 2 pcs at home');
    press(closed, 'row-a-duplicate');
    expect(onToggle).toHaveBeenCalledTimes(1);
    const open = render(<ShoppingItemRow {...rowProps({ duplicate: { open: true, text: 'Already have 2 pcs at home', onToggle } })} />);
    expect(texts(open)).toEqual(expect.arrayContaining(['shoppingV3.reason.atHome', 'Already have 2 pcs at home']));
    const plain = render(<ShoppingItemRow {...rowProps()} />);
    expect(texts(plain)).not.toContain('shoppingV3.reason.atHome');
  });

  it('every locale names the At home marker in a word or two', () => {
    const fs = require('fs');
    const path = require('path');
    const dir = path.join(__dirname, '../../../i18n/locales');
    for (const f of fs.readdirSync(dir).filter((n: string) => n.endsWith('.json'))) {
      const v = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')).shoppingV3.reason.atHome;
      expect(typeof v).toBe('string');
      expect(v.length).toBeLessThanOrEqual(12);
      expect(v).not.toMatch(/!/);
    }
    expect(require('../../../i18n/locales/ua.json').shoppingV3.reason.atHome).toBe('Є вдома');
    expect(require('../../../i18n/locales/en.json').shoppingV3.reason.atHome).toBe('At home');
  });
});

describe('ShoppingWeekCard', () => {
  it('ring, actual-price line and family line each run their handler', () => {
    const onRing = jest.fn();
    const onActual = jest.fn();
    const onFamily = jest.fn();
    const r = render(
      <ShoppingWeekCard
        ringLabel="€ —"
        ringSublabel="Tap to calculate"
        ringShare={0}
        ringA11y="€ —"
        onRingPress={onRing}
        title="12 items"
        subline="Covers 3 meals"
        actual={{ text: 'Tap to enter what you actually paid', onPress: onActual }}
        family={{ text: 'Anna added 2 items', active: false, locked: false, onPress: onFamily }}
      />,
    );
    expect(texts(r)).toEqual(expect.arrayContaining(['€ —', 'Tap to calculate', '12 items', 'Covers 3 meals', 'Anna added 2 items']));
    press(r, 'shopping-week-card-ring');
    press(r, 'shopping-week-card-actual');
    press(r, 'shopping-week-card-family');
    expect(onRing).toHaveBeenCalledTimes(1);
    expect(onActual).toHaveBeenCalledTimes(1);
    expect(onFamily).toHaveBeenCalledTimes(1);
  });

  it('hides the family and actual lines when the screen passes none', () => {
    const r = render(<ShoppingWeekCard ringLabel="0/3" ringShare={0} ringA11y="0/3" onRingPress={jest.fn()} title="3 items" />);
    expect(find(r, 'shopping-week-card-family')).toBeUndefined();
    expect(find(r, 'shopping-week-card-actual')).toBeUndefined();
  });

  it('Calculate sits under the ring with an icon, readable size, and taps the ring action', () => {
    const { StyleSheet, Text } = require('react-native');
    const { BudgetRing } = require('../BudgetRing');
    const onRing = jest.fn();
    const r = render(<ShoppingWeekCard ringLabel="€ —" ringShare={0} ringA11y="€ —, Calculate" onRingPress={onRing} ringCaption="Calculate" title="12 items" />);
    const caption = r.root.findByProps({ testID: 'shopping-week-card-ring-caption' });
    const label = caption.findByType(Text);
    expect(label.props.children).toBe('Calculate');
    expect(StyleSheet.flatten(label.props.style).fontSize).toBeGreaterThanOrEqual(12);
    expect(caption.findAll((n) => n.props.name === 'calculator-outline')).toHaveLength(1);
    expect(r.root.findByType(BudgetRing).findAll((n) => n.props.testID === 'shopping-week-card-ring-caption')).toHaveLength(0);
    expect(r.root.findByType(BudgetRing).findAllByType(Text).map((n) => n.props.children)).toEqual(['€ —']);
    press(r, 'shopping-week-card-ring');
    expect(onRing).toHaveBeenCalledTimes(1);
  });

  it('no caption when the ring already shows a total', () => {
    const r = render(<ShoppingWeekCard ringLabel="~€40" ringShare={0.4} ringA11y="~€40" onRingPress={jest.fn()} title="12 items" />);
    expect(r.root.findAll((n) => n.props.testID === 'shopping-week-card-ring-caption')).toHaveLength(0);
  });
});

describe('Calculate copy', () => {
  it('every locale has a short Calculate; UA reads Порахувати', () => {
    const fs = require('fs');
    const path = require('path');
    const dir = path.join(__dirname, '../../../i18n/locales');
    for (const f of fs.readdirSync(dir).filter((n: string) => n.endsWith('.json'))) {
      const v = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')).shoppingV3.week.calculate;
      expect(typeof v).toBe('string');
      expect(v.length).toBeLessThanOrEqual(12);
    }
    expect(require('../../../i18n/locales/en.json').shoppingV3.week.calculate).toBe('Calculate');
    expect(require('../../../i18n/locales/ua.json').shoppingV3.week.calculate).toBe('Порахувати');
  });
});

describe('Recipe and aisle cards', () => {
  it('recipe card: title opens the recipe, "Select all" selects the group', () => {
    const onTitle = jest.fn();
    const onSelect = jest.fn();
    const r = render(
      <ShoppingRecipeCard title="Shakshuka" subline="Tonight · 2 items missing" imageUrl={null} emoji="🍽️" onTitlePress={onTitle} selectLabel="Select all" allSelected={false} onSelectAll={onSelect} testID="rc">
        <></>
      </ShoppingRecipeCard>,
    );
    expect(texts(r)).toEqual(expect.arrayContaining(['Shakshuka', 'Tonight · 2 items missing', 'Select all']));
    press(r, 'rc-select-all');
    expect(onSelect).toHaveBeenCalledTimes(1);
    const title = r.root.findAll((n) => typeof n.props.onPress === 'function' && n.props.testID !== 'rc-select-all')[0];
    act(() => title.props.onPress());
    expect(onTitle).toHaveBeenCalledTimes(1);
  });

  it('aisle card shows its title and count', () => {
    const r = render(
      <ShoppingAisleCard title="Dairy & eggs" emoji="🥛" countLabel="3 items">
        <></>
      </ShoppingAisleCard>,
    );
    expect(texts(r)).toEqual(expect.arrayContaining(['Dairy & eggs', '3 items']));
  });
});

describe('ShoppingMoreMenu + StartShoppingBar', () => {
  it('menu closes, then runs the item; hidden when not visible', () => {
    jest.useFakeTimers();
    const order: string[] = [];
    const onClose = jest.fn(() => order.push('close'));
    const onClear = jest.fn(() => order.push('clear'));
    const r = render(
      <ShoppingMoreMenu
        visible
        onClose={onClose}
        items={[
          { key: 'edit', label: 'Select items', icon: 'checkbox-outline', onPress: jest.fn() },
          { key: 'clear', label: 'Clear list', icon: 'trash-outline', onPress: onClear, destructive: true },
        ]}
      />,
    );
    press(r, 'shopping-more-menu-clear');
    expect(order).toEqual(['close']);
    act(() => jest.runAllTimers());
    expect(order).toEqual(['close', 'clear']);
    jest.useRealTimers();
    expect(render(<ShoppingMoreMenu visible={false} onClose={jest.fn()} items={[]} />).toJSON()).toBeNull();
  });

  it('Clear list sits under a divider; the menu can drop from the header', () => {
    const r = render(
      <ShoppingMoreMenu
        visible
        onClose={jest.fn()}
        anchor={{ top: 120, right: 18 }}
        items={[
          { key: 'edit', label: 'Select', icon: 'checkbox-outline', onPress: jest.fn() },
          { key: 'budget', label: 'Budget', icon: 'wallet-outline', onPress: jest.fn() },
          { key: 'clear', label: 'Clear list', icon: 'trash-outline', onPress: jest.fn(), destructive: true, separator: true },
        ]}
      />,
    );
    expect(r.root.findAll((n) => n.props.testID === 'shopping-more-menu-separator' && typeof n.type === 'string')).toHaveLength(1);
    const anchored = r.root.findAll((n) => Array.isArray(n.props.style) && n.props.style.some((st: any) => st && st.top === 120 && st.right === 18));
    expect(anchored.length).toBeGreaterThan(0);
    // A solid panel under the items, so the page does not show through.
    const panel = r.root.findAll((n) => n.props.testID === 'shopping-more-menu-panel' && typeof n.type === 'string')[0];
    expect(panel.props.style).toEqual(expect.arrayContaining([expect.objectContaining({ backgroundColor: '#121212' })]));
  });

  it('Start shopping fires once', () => {
    const onPress = jest.fn();
    const r = render(<StartShoppingBar label="Start shopping" countLabel="12 items" bottom={80} onPress={onPress} />);
    press(r, 'start-shopping');
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});

const BUBBLES: BubbleView[] = [
  { id: 'essentials:eggs', kind: 'essentials', label: 'Essentials', text: 'Eggs are running low, add them?', emoji: '🥚', action: 'add', actionLabel: 'Add' },
  { id: 'recipe:feta', kind: 'recipe', label: "Tonight's recipe", text: "Tonight's recipe needs feta.", emoji: '🧀', action: 'add', actionLabel: 'Add' },
  { id: 'budget:l1', kind: 'budget', label: 'Budget', text: '€6 over budget, I can swap a few items.', emoji: null, action: 'review', actionLabel: 'Review' },
];

describe('ShoppingHoloBubbles', () => {
  const base = { anchor: null, askLabel: 'Ask Holo about your list', closeHint: 'Tap outside to close', closeA11y: 'Close' };

  it('renders the bubbles plus "Ask Holo"; Ask closes and opens the chat', () => {
    const onAsk = jest.fn();
    const onClose = jest.fn();
    const r = render(<ShoppingHoloBubbles visible {...base} bubbles={BUBBLES} onAsk={onAsk} onAction={jest.fn()} onClose={onClose} />);
    expect(texts(r)).toEqual(expect.arrayContaining([...BUBBLES.map((b) => b.text), 'Ask Holo about your list']));
    press(r, 'shopping-holo-bubbles-ask');
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onAsk).toHaveBeenCalledTimes(1);
  });

  it('Add runs once and stays open; Review closes when the screen says so; tap outside closes', () => {
    const onAction = jest.fn((b: BubbleView) => b.action === 'review');
    const onClose = jest.fn();
    const r = render(<ShoppingHoloBubbles visible {...base} bubbles={BUBBLES} onAsk={jest.fn()} onAction={onAction} onClose={onClose} />);
    press(r, 'shopping-holo-bubbles-recipe-action');
    expect(onAction).toHaveBeenCalledWith(BUBBLES[1]);
    expect(onClose).not.toHaveBeenCalled();
    expect(find(r, 'shopping-holo-bubbles-recipe-action').props.disabled).toBe(true);
    press(r, 'shopping-holo-bubbles-budget-action');
    expect(onClose).toHaveBeenCalledTimes(1);
    press(r, 'shopping-holo-bubbles-backdrop');
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('renders nothing when closed', () => {
    const r = render(<ShoppingHoloBubbles visible={false} {...base} bubbles={BUBBLES} onAsk={jest.fn()} onAction={jest.fn()} onClose={jest.fn()} />);
    expect(r.toJSON()).toBeNull();
  });
});

describe('ShoppingDailyBubble', () => {
  it('+ runs its action; tapping the bubble dismisses it; it has no way into the chat', () => {
    const onAction = jest.fn();
    const onDismiss = jest.fn();
    const r = render(<ShoppingDailyBubble bubble={BUBBLES[0]} moreLabel="2 more ideas · tap Holo" dismissA11y="Not now" onAction={onAction} onDismiss={onDismiss} />);
    expect(texts(r)).toEqual(expect.arrayContaining([BUBBLES[0].text, '2 more ideas · tap Holo']));
    expect(find(r, 'shopping-daily-bubble-ask')).toBeUndefined();
    press(r, 'shopping-daily-bubble-action');
    expect(onAction).toHaveBeenCalledWith(BUBBLES[0]);
    expect(onDismiss).not.toHaveBeenCalled();
    press(r, 'shopping-daily-bubble');
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });
});

describe('item count on the shopping header', () => {
  it('prints the real count on every plan, never "?"', () => {
    const fs = require('fs');
    const path = require('path');
    const src = fs.readFileSync(path.join(__dirname, '../../../screens/shopping/ShoppingListScreen.tsx'), 'utf8');
    expect(src).not.toMatch(/`\? \$\{t\('shopping\.hero\.items'/);
    expect(src.match(/t\('shoppingV3\.week\.items', \{ count: shoppingItems\.length \}\)/g)).toHaveLength(2);
  });

  it('has a counted plural in every locale', () => {
    const fs = require('fs');
    const path = require('path');
    const dir = path.join(__dirname, '../../../i18n/locales');
    for (const f of fs.readdirSync(dir).filter((n: string) => n.endsWith('.json'))) {
      const week = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')).shoppingV3.week;
      expect(week.items_one).toContain('{{count}}');
      expect(week.items_other).toContain('{{count}}');
    }
  });
});
